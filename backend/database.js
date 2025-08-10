const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');

const dbPath = process.env.DB_PATH || './clinic.db';

class Database {
  constructor() {
    this.db = new sqlite3.Database(dbPath, (err) => {
      if (err) {
        console.error('Error opening database:', err.message);
      } else {
        console.log('Connected to SQLite database');
        this.initTables();
      }
    });
  }

  initTables() {
    // Create users table
    this.db.run(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT CHECK(role IN ('patient', 'admin')) DEFAULT 'patient',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `, (err) => {
      if (err) {
        console.error('Error creating users table:', err);
      } else {
        this.seedAdminUser();
      }
    });

    // Create slots table
    this.db.run(`
      CREATE TABLE IF NOT EXISTS slots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        start_at TEXT NOT NULL,
        end_at TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `, (err) => {
      if (err) {
        console.error('Error creating slots table:', err);
      } else {
        this.generateSlots();
      }
    });

    // Create bookings table
    this.db.run(`
      CREATE TABLE IF NOT EXISTS bookings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        slot_id INTEGER NOT NULL UNIQUE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users (id),
        FOREIGN KEY (slot_id) REFERENCES slots (id)
      )
    `, (err) => {
      if (err) {
        console.error('Error creating bookings table:', err);
      }
    });
  }

  async seedAdminUser() {
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@example.com';
    const adminPassword = process.env.ADMIN_PASSWORD || 'Passw0rd!';
    
    // Check if admin already exists
    this.db.get('SELECT id FROM users WHERE email = ?', [adminEmail], async (err, row) => {
      if (err) {
        console.error('Error checking admin user:', err);
        return;
      }
      
      if (!row) {
        const hashedPassword = await bcrypt.hash(adminPassword, 10);
        this.db.run(
          'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
          ['Admin User', adminEmail, hashedPassword, 'admin'],
          (err) => {
            if (err) {
              console.error('Error creating admin user:', err);
            } else {
              console.log('Admin user seeded successfully');
            }
          }
        );
      }
    });

    // Seed test patient
    const patientEmail = 'patient@example.com';
    const patientPassword = 'Passw0rd!';
    
    this.db.get('SELECT id FROM users WHERE email = ?', [patientEmail], async (err, row) => {
      if (err) return;
      
      if (!row) {
        const hashedPassword = await bcrypt.hash(patientPassword, 10);
        this.db.run(
          'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
          ['Test Patient', patientEmail, hashedPassword, 'patient'],
          (err) => {
            if (err) {
              console.error('Error creating test patient:', err);
            } else {
              console.log('Test patient seeded successfully');
            }
          }
        );
      }
    });
  }

  generateSlots() {
    // Check if slots already exist
    this.db.get('SELECT COUNT(*) as count FROM slots', (err, row) => {
      if (err) {
        console.error('Error checking slots:', err);
        return;
      }
      
      if (row.count === 0) {
        console.log('Generating slots for next 7 days...');
        const slots = [];
        const today = new Date();
        
        for (let day = 0; day < 7; day++) {
          const date = new Date(today);
          date.setDate(today.getDate() + day);
          
          // Skip weekends for this demo
          if (date.getDay() === 0 || date.getDay() === 6) continue;
          
          for (let hour = 9; hour < 17; hour++) {
            for (let minute = 0; minute < 60; minute += 30) {
              const startTime = new Date(date);
              startTime.setHours(hour, minute, 0, 0);
              
              const endTime = new Date(startTime);
              endTime.setMinutes(startTime.getMinutes() + 30);
              
              slots.push({
                start_at: startTime.toISOString(),
                end_at: endTime.toISOString()
              });
            }
          }
        }
        
        // Insert all slots
        const stmt = this.db.prepare('INSERT INTO slots (start_at, end_at) VALUES (?, ?)');
        slots.forEach(slot => {
          stmt.run(slot.start_at, slot.end_at);
        });
        stmt.finalize();
        
        console.log(`Generated ${slots.length} slots`);
      }
    });
  }

  close() {
    this.db.close((err) => {
      if (err) {
        console.error('Error closing database:', err.message);
      } else {
        console.log('Database connection closed');
      }
    });
  }
}

module.exports = new Database();
