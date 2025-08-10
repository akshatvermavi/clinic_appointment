import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { slotsAPI, bookingsAPI } from '../services/api';

const PatientDashboard = () => {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('slots');
  const [slots, setSlots] = useState([]);
  const [myBookings, setMyBookings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    loadSlots();
    loadMyBookings();
  }, []);

  const loadSlots = async () => {
    try {
      setLoading(true);
      const today = new Date().toISOString().split('T')[0];
      const endDate = new Date();
      endDate.setDate(endDate.getDate() + 7);
      const to = endDate.toISOString().split('T')[0];
      
      const response = await slotsAPI.getSlots({ from: today, to });
      setSlots(response.data);
    } catch (error) {
      setError('Failed to load slots');
    } finally {
      setLoading(false);
    }
  };

  const loadMyBookings = async () => {
    try {
      const response = await bookingsAPI.getMyBookings();
      setMyBookings(response.data);
    } catch (error) {
      setError('Failed to load bookings');
    }
  };

  const handleBookSlot = async (slotId) => {
    try {
      setLoading(true);
      await slotsAPI.bookSlot(slotId);
      setSuccess('Slot booked successfully!');
      setTimeout(() => setSuccess(''), 3000);
      await loadSlots();
      await loadMyBookings();
    } catch (error) {
      setError(error.response?.data?.error?.message || 'Failed to book slot');
      setTimeout(() => setError(''), 3000);
    } finally {
      setLoading(false);
    }
  };

  const formatDateTime = (dateString) => {
    return new Date(dateString).toLocaleString();
  };

  const formatTime = (dateString) => {
    return new Date(dateString).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString();
  };

  // Group slots by date
  const groupedSlots = slots.reduce((groups, slot) => {
    const date = formatDate(slot.start_at);
    if (!groups[date]) {
      groups[date] = [];
    }
    groups[date].push(slot);
    return groups;
  }, {});

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white shadow">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16">
            <div className="flex items-center">
              <h1 className="text-xl font-semibold">Clinic Appointments</h1>
            </div>
            <div className="flex items-center space-x-4">
              <span className="text-sm text-gray-700">Welcome, {user?.name}</span>
              <button
                onClick={logout}
                className="bg-red-600 hover:bg-red-700 text-white px-3 py-1 rounded text-sm"
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      </nav>

      <div className="max-w-7xl mx-auto py-6 sm:px-6 lg:px-8">
        <div className="px-4 py-6 sm:px-0">
          {error && (
            <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4">
              {error}
            </div>
          )}
          
          {success && (
            <div className="bg-green-100 border border-green-400 text-green-700 px-4 py-3 rounded mb-4">
              {success}
            </div>
          )}

          <div className="border-b border-gray-200">
            <nav className="-mb-px flex">
              <button
                onClick={() => setActiveTab('slots')}
                className={`whitespace-nowrap py-2 px-1 border-b-2 font-medium text-sm ${
                  activeTab === 'slots'
                    ? 'border-indigo-500 text-indigo-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
              >
                Available Slots
              </button>
              <button
                onClick={() => setActiveTab('bookings')}
                className={`ml-8 whitespace-nowrap py-2 px-1 border-b-2 font-medium text-sm ${
                  activeTab === 'bookings'
                    ? 'border-indigo-500 text-indigo-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
              >
                My Bookings ({myBookings.length})
              </button>
            </nav>
          </div>

          <div className="mt-6">
            {activeTab === 'slots' && (
              <div>
                <h2 className="text-lg font-medium mb-4">Available Slots (Next 7 Days)</h2>
                {loading ? (
                  <div className="text-center py-4">Loading...</div>
                ) : (
                  <div className="space-y-6">
                    {Object.entries(groupedSlots).map(([date, dateSlots]) => (
                      <div key={date} className="bg-white shadow rounded-lg p-6">
                        <h3 className="text-lg font-medium mb-4">{date}</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                          {dateSlots.map((slot) => (
                            <div
                              key={slot.id}
                              className="border border-gray-200 rounded-lg p-3 hover:border-indigo-300"
                            >
                              <div className="text-sm font-medium">
                                {formatTime(slot.start_at)} - {formatTime(slot.end_at)}
                              </div>
                              <button
                                onClick={() => handleBookSlot(slot.id)}
                                disabled={loading}
                                className="mt-2 w-full bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1 rounded text-sm disabled:opacity-50"
                              >
                                Book
                              </button>
                            </div>
                          ))}
                        </div>
                        {dateSlots.length === 0 && (
                          <p className="text-gray-500">No slots available for this date.</p>
                        )}
                      </div>
                    ))}
                    {Object.keys(groupedSlots).length === 0 && (
                      <div className="text-center py-8">
                        <p className="text-gray-500">No available slots found.</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'bookings' && (
              <div>
                <h2 className="text-lg font-medium mb-4">My Bookings</h2>
                <div className="bg-white shadow overflow-hidden sm:rounded-md">
                  {myBookings.length > 0 ? (
                    <ul className="divide-y divide-gray-200">
                      {myBookings.map((booking) => (
                        <li key={booking.id} className="px-6 py-4">
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="text-sm font-medium text-gray-900">
                                {formatDate(booking.start_at)} at {formatTime(booking.start_at)} - {formatTime(booking.end_at)}
                              </p>
                              <p className="text-sm text-gray-500">
                                Booked on {formatDateTime(booking.created_at)}
                              </p>
                            </div>
                            <div className="text-sm text-green-600">
                              Confirmed
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="text-center py-8">
                      <p className="text-gray-500">You haven't booked any appointments yet.</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default PatientDashboard;
