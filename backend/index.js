require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const database = require('./database');
const { authenticateToken, requireRole } = require('./middleware/auth');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors({
  origin: process.env.NODE_ENV === 'production' 
    ? ['https://your-frontend-domain.com'] 
    : ['http://localhost:3000', 'http://localhost:5173']
}));
app.use(express.json());

// Basic rate limiting (simple in-memory implementation)
const loginAttempts = new Map();
const RATE_LIMIT_WINDOW = 15 * 60 * 1000; // 15 minutes
const MAX_LOGIN_ATTEMPTS = 5;

const rateLimitLogin = (req, res, next) => {
  const ip = req.ip || req.connection.remoteAddress;
  const now = Date.now();
  
  if (!loginAttempts.has(ip)) {
    loginAttempts.set(ip, { count: 0, resetTime: now + RATE_LIMIT_WINDOW });
  }
  
  const attempts = loginAttempts.get(ip);
  
  if (now > attempts.resetTime) {
    attempts.count = 0;
    attempts.resetTime = now + RATE_LIMIT_WINDOW;
  }
  
  if (attempts.count >= MAX_LOGIN_ATTEMPTS) {
    return res.status(429).json({
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many login attempts. Please try again later.'
      }
    });
  }
  
  next();
};

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Register endpoint
app.post('/api/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    
    // Basic validation
    if (!name || !email || !password) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Name, email, and password are required'
        }
      });
    }
    
    if (password.length < 8) {
      return res.status(400).json({
        error: {
          code: 'WEAK_PASSWORD',
          message: 'Password must be at least 8 characters long'
        }
      });
    }
    
    // Check if user already exists
    database.db.get('SELECT id FROM users WHERE email = ?', [email], async (err, row) => {
      if (err) {
        console.error('Database error:', err);
        return res.status(500).json({
          error: {
            code: 'DATABASE_ERROR',
            message: 'Internal server error'
          }
        });
      }
      
      if (row) {
        return res.status(409).json({
          error: {
            code: 'EMAIL_EXISTS',
            message: 'User with this email already exists'
          }
        });
      }
      
      // Hash password and create user
      const hashedPassword = await bcrypt.hash(password, 10);
      database.db.run(
        'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
        [name, email, hashedPassword, 'patient'],
        function(err) {
          if (err) {
            console.error('Database error:', err);
            return res.status(500).json({
              error: {
                code: 'DATABASE_ERROR',
                message: 'Failed to create user'
              }
            });
          }
          
          res.status(201).json({
            message: 'User created successfully',
            userId: this.lastID
          });
        }
      );
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error'
      }
    });
  }
});

// Login endpoint
app.post('/api/login', rateLimitLogin, async (req, res) => {
  try {
    const { email, password } = req.body;
    
    if (!email || !password) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Email and password are required'
        }
      });
    }
    
    database.db.get('SELECT * FROM users WHERE email = ?', [email], async (err, user) => {
      if (err) {
        console.error('Database error:', err);
        return res.status(500).json({
          error: {
            code: 'DATABASE_ERROR',
            message: 'Internal server error'
          }
        });
      }
      
      if (!user) {
        // Increment login attempts
        const ip = req.ip || req.connection.remoteAddress;
        const attempts = loginAttempts.get(ip);
        if (attempts) attempts.count++;
        
        return res.status(401).json({
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Invalid email or password'
          }
        });
      }
      
      const validPassword = await bcrypt.compare(password, user.password_hash);
      
      if (!validPassword) {
        // Increment login attempts
        const ip = req.ip || req.connection.remoteAddress;
        const attempts = loginAttempts.get(ip);
        if (attempts) attempts.count++;
        
        return res.status(401).json({
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Invalid email or password'
          }
        });
      }
      
      // Create JWT token
      const token = jwt.sign(
        { userId: user.id, email: user.email, role: user.role },
        process.env.JWT_SECRET,
        { expiresIn: '24h' }
      );
      
      // Clear login attempts on successful login
      const ip = req.ip || req.connection.remoteAddress;
      loginAttempts.delete(ip);
      
      res.json({
        token,
        role: user.role,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role
        }
      });
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error'
      }
    });
  }
});

// Get available slots
app.get('/api/slots', (req, res) => {
  try {
    const { from, to } = req.query;
    
    let query = `
      SELECT s.* 
      FROM slots s 
      LEFT JOIN bookings b ON s.id = b.slot_id 
      WHERE b.slot_id IS NULL
    `;
    
    const params = [];
    
    if (from) {
      query += ' AND s.start_at >= ?';
      params.push(from);
    }
    
    if (to) {
      query += ' AND s.start_at <= ?';
      params.push(to);
    }
    
    query += ' ORDER BY s.start_at';
    
    database.db.all(query, params, (err, slots) => {
      if (err) {
        console.error('Database error:', err);
        return res.status(500).json({
          error: {
            code: 'DATABASE_ERROR',
            message: 'Failed to fetch slots'
          }
        });
      }
      
      res.json(slots);
    });
  } catch (error) {
    console.error('Slots error:', error);
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error'
      }
    });
  }
});

// Book a slot
app.post('/api/book', authenticateToken, (req, res) => {
  try {
    const { slotId } = req.body;
    const userId = req.user.userId;
    
    if (!slotId) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Slot ID is required'
        }
      });
    }
    
    // Check if slot exists and is available
    database.db.get('SELECT id FROM slots WHERE id = ?', [slotId], (err, slot) => {
      if (err) {
        console.error('Database error:', err);
        return res.status(500).json({
          error: {
            code: 'DATABASE_ERROR',
            message: 'Internal server error'
          }
        });
      }
      
      if (!slot) {
        return res.status(404).json({
          error: {
            code: 'SLOT_NOT_FOUND',
            message: 'Slot not found'
          }
        });
      }
      
      // Try to book the slot
      database.db.run(
        'INSERT INTO bookings (user_id, slot_id) VALUES (?, ?)',
        [userId, slotId],
        function(err) {
          if (err) {
            if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
              return res.status(409).json({
                error: {
                  code: 'SLOT_TAKEN',
                  message: 'This slot has already been booked'
                }
              });
            }
            
            console.error('Database error:', err);
            return res.status(500).json({
              error: {
                code: 'DATABASE_ERROR',
                message: 'Failed to book slot'
              }
            });
          }
          
          res.status(201).json({
            message: 'Slot booked successfully',
            bookingId: this.lastID
          });
        }
      );
    });
  } catch (error) {
    console.error('Booking error:', error);
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error'
      }
    });
  }
});

// Get user's bookings
app.get('/api/my-bookings', authenticateToken, (req, res) => {
  try {
    const userId = req.user.userId;
    
    database.db.all(`
      SELECT b.id, b.created_at, s.start_at, s.end_at
      FROM bookings b
      JOIN slots s ON b.slot_id = s.id
      WHERE b.user_id = ?
      ORDER BY s.start_at
    `, [userId], (err, bookings) => {
      if (err) {
        console.error('Database error:', err);
        return res.status(500).json({
          error: {
            code: 'DATABASE_ERROR',
            message: 'Failed to fetch bookings'
          }
        });
      }
      
      res.json(bookings);
    });
  } catch (error) {
    console.error('My bookings error:', error);
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error'
      }
    });
  }
});

// Get all bookings (admin only)
app.get('/api/all-bookings', authenticateToken, requireRole('admin'), (req, res) => {
  try {
    database.db.all(`
      SELECT b.id, b.created_at, s.start_at, s.end_at, u.name, u.email
      FROM bookings b
      JOIN slots s ON b.slot_id = s.id
      JOIN users u ON b.user_id = u.id
      ORDER BY s.start_at
    `, (err, bookings) => {
      if (err) {
        console.error('Database error:', err);
        return res.status(500).json({
          error: {
            code: 'DATABASE_ERROR',
            message: 'Failed to fetch all bookings'
          }
        });
      }
      
      res.json(bookings);
    });
  } catch (error) {
    console.error('All bookings error:', error);
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error'
      }
    });
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Internal server error'
    }
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'Endpoint not found'
    }
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\nShutting down gracefully...');
  database.close();
  process.exit(0);
});

module.exports = app;
