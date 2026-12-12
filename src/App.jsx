
import { useState, useEffect } from 'react';
import { supabase } from './lib/supabaseClient';
import './App.css';

// Convert a database timestamp into the local date/time format
function toLocalDateTimeInput(value) {
  if (!value) return '';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '';

  const localDate = new Date(
    date.getTime() - date.getTimezoneOffset() * 60000
  );

  return localDate.toISOString().slice(0, 16);
}

// Show an estimated time in an easy-to-read local format for customers
function formatEstimatedTime(value) {
  if (!value) return '';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '';

  return date.toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function App() {
  // The staff page (login + dashboard) lives at /staff
  const isStaffPage = window.location.pathname.startsWith('/staff');

  const [services, setServices] = useState([]);
  const [specialists, setSpecialists] = useState([]);
  const [selectedService, setSelectedService] = useState('All services');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Authentication states
  const [session, setSession] = useState(null);
  const [currentSpecialist, setCurrentSpecialist] = useState(null);
  const [showLogin, setShowLogin] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);

  // Availability management states
  const [selectedAvailability, setSelectedAvailability] = useState('');
  const [estimateDateTime, setEstimateDateTime] = useState('');
  const [estimateUnknown, setEstimateUnknown] = useState(false);
  const [availabilitySaving, setAvailabilitySaving] = useState(false);
  const [availabilityMessage, setAvailabilityMessage] = useState('');
  const [availabilityError, setAvailabilityError] = useState('');

  // Specialist queue dashboard states
  const [queueEntries, setQueueEntries] = useState([]);
  const [queueLoading, setQueueLoading] = useState(false);
  const [queueError, setQueueError] = useState('');
  const [queueBusyId, setQueueBusyId] = useState(null);

  // Customer join-queue states
  const [joinSpecialistId, setJoinSpecialistId] = useState(null);
  const [joinServiceId, setJoinServiceId] = useState('');
  const [joinName, setJoinName] = useState('');
  const [joinPhone, setJoinPhone] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [joinResult, setJoinResult] = useState(null);

  // Load public homepage data
  useEffect(() => {
    async function loadSalonData() {
      try {
        setLoading(true);
        setError('');

        const [servicesResult, specialistsResult] = await Promise.all([
          supabase
            .from('services')
            .select('id, name, description')
            .eq('is_active', true)
            .order('name'),

          supabase.rpc('get_public_availability'),
        ]);

        if (servicesResult.error) throw servicesResult.error;
        if (specialistsResult.error) throw specialistsResult.error;

        setServices(servicesResult.data || []);
        setSpecialists(specialistsResult.data || []);
      } catch (err) {
        console.error('Error loading SalonFlow data:', err);
        setError('Unable to load salon information. Please try again.');
      } finally {
        setLoading(false);
      }
    }

    loadSalonData();
  }, []);

  // Check existing login session and listen for authentication changes
  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        console.error('Session error:', error);
        return;
      }

      if (mounted) {
        setSession(data.session);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (mounted) {
        setSession(newSession);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Load the profile belonging to the authenticated specialist
  useEffect(() => {
    let active = true;

    async function loadSpecialistProfile() {
      if (!session?.user?.id) {
        setCurrentSpecialist(null);
        setSelectedAvailability('');
        setEstimateDateTime('');
        setEstimateUnknown(false);
        return;
      }

      setProfileLoading(true);

      const { data, error } = await supabase
        .from('specialists')
        .select(
          'id, full_name, email, availability, estimated_available_at'
        )
        .eq('auth_user_id', session.user.id)
        .single();

      if (!active) return;

      if (error) {
        console.error('Specialist profile error:', error);
        setCurrentSpecialist(null);
        setLoginError(
          'Your account is authenticated, but your specialist profile could not be loaded.'
        );
      } else {
        setCurrentSpecialist(data);
        setSelectedAvailability(data.availability);

        setEstimateDateTime(
          toLocalDateTimeInput(data.estimated_available_at)
        );

        setEstimateUnknown(!data.estimated_available_at);

        setLoginError('');
        setAvailabilityMessage('');
        setAvailabilityError('');
        setShowLogin(false);
      }

      setProfileLoading(false);
    }

    loadSpecialistProfile();

    return () => {
      active = false;
    };
  }, [session]);

  // Specialist login
  async function handleLogin(event) {
    event.preventDefault();

    setLoginError('');
    setLoginLoading(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: loginEmail.trim(),
        password: loginPassword,
      });

      if (error) throw error;

      setLoginPassword('');
    } catch (err) {
      console.error('Login error:', err);
      setLoginError(
        err.message === 'Invalid login credentials'
          ? 'Incorrect email or password. Please try again.'
          : err.message
      );
    } finally {
      setLoginLoading(false);
    }
  }

  // Specialist logout
  async function handleLogout() {
    const { error } = await supabase.auth.signOut();

    if (error) {
      console.error('Logout error:', error);
      setLoginError('Unable to log out. Please try again.');
      return;
    }

    setCurrentSpecialist(null);
    setSelectedAvailability('');
    setEstimateDateTime('');
    setEstimateUnknown(false);
    setLoginEmail('');
    setLoginPassword('');
    setLoginError('');
    setAvailabilityMessage('');
    setAvailabilityError('');
    setShowLogin(false);
  }

  // Save specialist availability and estimated return time
  async function handleAvailabilitySave() {
    if (!currentSpecialist || !selectedAvailability) return;

    setAvailabilityMessage('');
    setAvailabilityError('');

    if (
      !['Available', 'Busy', 'Unavailable'].includes(
        selectedAvailability
      )
    ) {
      setAvailabilityError('Please select a valid availability option.');
      return;
    }

    let estimatedAvailableAt = null;

    if (selectedAvailability !== 'Available' && !estimateUnknown) {
      if (!estimateDateTime) {
        setAvailabilityError(
          'Please enter your estimated availability date and time, or select "I don\'t know yet".'
        );
        return;
      }

      const selectedDate = new Date(estimateDateTime);

      if (Number.isNaN(selectedDate.getTime())) {
        setAvailabilityError('Please enter a valid date and time.');
        return;
      }

      if (selectedDate <= new Date()) {
        setAvailabilityError(
          'Your estimated availability must be in the future.'
        );
        return;
      }

      estimatedAvailableAt = selectedDate.toISOString();
    }

    const hasChanged =
      selectedAvailability !== currentSpecialist.availability ||
      estimatedAvailableAt !==
        (currentSpecialist.estimated_available_at || null);

    if (!hasChanged) {
      setAvailabilityMessage('Your information is already up to date.');
      return;
    }

    setAvailabilitySaving(true);

    try {
      const { data, error } = await supabase
        .from('specialists')
        .update({
          availability: selectedAvailability,
          estimated_available_at: estimatedAvailableAt,
        })
        .eq('id', currentSpecialist.id)
        .select(
          'id, full_name, email, availability, estimated_available_at'
        )
        .single();

      if (error) throw error;

      setCurrentSpecialist(data);

      setEstimateDateTime(
        toLocalDateTimeInput(data.estimated_available_at)
      );

      setEstimateUnknown(!data.estimated_available_at);

      setAvailabilityMessage(
        'Your availability information has been updated successfully!'
      );

      const { data: publicData, error: publicError } =
        await supabase.rpc('get_public_availability');

      if (publicError) {
        console.error('Public availability refresh error:', publicError);
      } else {
        setSpecialists(publicData || []);
      }
    } catch (err) {
      console.error('Availability update error:', err);

      setAvailabilityError(
        err.message || 'Unable to update availability. Please try again.'
      );
    } finally {
      setAvailabilitySaving(false);
    }
  }

  // Load the logged-in specialist's own active queue
  async function loadQueue(specialistId) {
    if (!specialistId) {
      setQueueEntries([]);
      return;
    }

    setQueueLoading(true);
    setQueueError('');

    const { data, error } = await supabase
      .from('queue_entries')
      .select(
        'id, customer_name, phone_number, service_id, queue_position, status, created_at'
      )
      .eq('specialist_id', specialistId)
      .in('status', ['Waiting', 'In Progress'])
      .order('queue_position', { ascending: true });

    if (error) {
      console.error('Queue load error:', error);
      setQueueError('Unable to load your queue. Please try again.');
      setQueueEntries([]);
    } else {
      setQueueEntries(data || []);
    }

    setQueueLoading(false);
  }

  useEffect(() => {
    loadQueue(currentSpecialist?.id);
  }, [currentSpecialist?.id]);

  // Change the status of one queue entry (specialist only)
  async function updateQueueStatus(entryId, newStatus) {
    if (!currentSpecialist) return;

    setQueueError('');
    setQueueBusyId(entryId);

    const { error } = await supabase
      .from('queue_entries')
      .update({ status: newStatus })
      .eq('id', entryId)
      .eq('specialist_id', currentSpecialist.id);

    if (error) {
      console.error('Queue update error:', error);
      setQueueError('Unable to update this customer. Please try again.');
    } else {
      await loadQueue(currentSpecialist.id);

      const { data: publicData, error: publicError } =
        await supabase.rpc('get_public_availability');

      if (!publicError) {
        setSpecialists(publicData || []);
      }
    }

    setQueueBusyId(null);
  }

  // Open the join-queue form for one specialist
  function openJoinForm(specialist) {
    setJoinSpecialistId(specialist.specialist_id);
    setJoinName('');
    setJoinPhone('');
    setJoinError('');
    setJoinResult(null);

    const preselected = services.find(
      (service) =>
        service.name === selectedService &&
        (specialist.services || []).includes(service.name)
    );

    setJoinServiceId(preselected ? preselected.id : '');
  }

  // Close the join-queue form and clear customer information
  function closeJoinForm() {
    setJoinSpecialistId(null);
    setJoinServiceId('');
    setJoinName('');
    setJoinPhone('');
    setJoinError('');
    setJoinResult(null);
  }

  // Customer joins a specialist's walk-in queue
  async function handleJoinQueue(event, specialist) {
    event.preventDefault();

    setJoinError('');

    const cleanName = joinName.trim();

    if (cleanName.length < 2) {
      setJoinError('Please enter your name (at least 2 characters).');
      return;
    }

    if (!joinServiceId) {
      setJoinError('Please select a service.');
      return;
    }

    // Clean and normalise the South African phone number
    let cleanPhone = joinPhone.trim().replace(/[\s()-]/g, '');

    if (cleanPhone.startsWith('+27')) {
      cleanPhone = '0' + cleanPhone.slice(3);
    } else if (cleanPhone.startsWith('27')) {
      cleanPhone = '0' + cleanPhone.slice(2);
    }

    // Validate South African mobile numbers
    const phonePattern = /^0[6-8][0-9]{8}$/;

    if (!phonePattern.test(cleanPhone)) {
      setJoinError(
        'Please enter a valid South African mobile number, e.g. 0821234567.'
      );
      return;
    }

    setJoining(true);

    try {
      // Call the four-parameter phone-aware database function
      const { data, error } = await supabase.rpc('join_queue', {
        p_specialist_id: specialist.specialist_id,
        p_service_id: joinServiceId,
        p_customer_name: cleanName,
        p_phone: cleanPhone,
      });

      if (error) throw error;

      const row = Array.isArray(data) ? data[0] : data;

      setJoinResult({
        peopleAhead: Number(row?.people_ahead ?? 0),
      });

      // Refresh the public waiting counts
      const { data: publicData, error: publicError } =
        await supabase.rpc('get_public_availability');

      if (publicError) {
        console.error('Public availability refresh error:', publicError);
      } else {
        setSpecialists(publicData || []);
      }
    } catch (err) {
      console.error('Join queue error:', err);
      setJoinError(
        err.message || 'Unable to join the queue. Please try again.'
      );
    } finally {
      setJoining(false);
    }
  }

  const filteredSpecialists =
    selectedService === 'All services'
      ? specialists
      : specialists.filter((specialist) =>
          (specialist.services || []).includes(selectedService)
        );

  const getInitial = (name) =>
    name?.charAt(0)?.toUpperCase() || '?';

  return (
    <div className="app">
      <header className="navbar">
        <a href={isStaffPage ? '/staff' : '/'} className="logo">
          THOBILE’S <span>HAIR Salon</span>
        </a>

        {isStaffPage ? (
          <nav>
            <a href="/">← Back to customer site</a>
          </nav>
        ) : (
          <nav>
            <a href="#services">Services</a>
            <a href="#specialists">Specialists</a>
            <a href="#how-it-works">How it works</a>
          </nav>
        )}

        {isStaffPage && session && (
          <button
            className="nav-button"
            onClick={handleLogout}
            style={{ cursor: 'pointer', border: 'none' }}
          >
            Log out
          </button>
        )}
      </header>

      <main>
        {/* Specialist login section */}
        {isStaffPage && !session && (
          <section
            style={{
              maxWidth: '450px',
              margin: '40px auto',
              padding: '30px',
              background: '#ffffff',
              borderRadius: '16px',
              boxShadow: '0 5px 25px rgba(0,0,0,0.08)',
            }}
          >
            <h2 style={{ marginBottom: '10px' }}>
              Specialist Login
            </h2>

            <p style={{ marginBottom: '25px', color: '#666' }}>
              Sign in to manage your availability and customer queue.
            </p>

            <form onSubmit={handleLogin}>
              <label
                htmlFor="login-email"
                style={{ display: 'block', marginBottom: '8px' }}
              >
                Email address
              </label>

              <input
                id="login-email"
                type="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="Enter your email"
                required
                autoComplete="username"
                style={{
                  width: '100%',
                  padding: '13px',
                  marginBottom: '18px',
                  border: '1px solid #ddd',
                  borderRadius: '8px',
                  boxSizing: 'border-box',
                }}
              />

              <label
                htmlFor="login-password"
                style={{ display: 'block', marginBottom: '8px' }}
              >
                Password
              </label>

              <input
                id="login-password"
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Enter your password"
                required
                autoComplete="current-password"
                style={{
                  width: '100%',
                  padding: '13px',
                  marginBottom: '18px',
                  border: '1px solid #ddd',
                  borderRadius: '8px',
                  boxSizing: 'border-box',
                }}
              />

              {loginError && (
                <p style={{ color: '#dc2626', marginBottom: '15px' }}>
                  {loginError}
                </p>
              )}

              <button
                type="submit"
                disabled={loginLoading}
                className="primary-button"
                style={{
                  width: '100%',
                  border: 'none',
                  cursor: 'pointer',
                  opacity: loginLoading ? 0.6 : 1,
                }}
              >
                {loginLoading ? 'Signing in...' : 'Sign in'}
              </button>

              <a
                href="/"
                style={{
                  display: 'block',
                  textAlign: 'center',
                  padding: '12px',
                  marginTop: '10px',
                  color: '#666',
                }}
              >
                ← Back to customer site
              </a>
            </form>
          </section>
        )}

        {/* Specialist dashboard */}
        {isStaffPage && session && (
          <section
            style={{
              maxWidth: '900px',
              margin: '35px auto',
              padding: '30px',
              background: '#f5f0ff',
              borderRadius: '14px',
            }}
          >
            {profileLoading ? (
              <p>Loading your specialist profile...</p>
            ) : currentSpecialist ? (
              <>
                <h2>Welcome, {currentSpecialist.full_name}!</h2>

                <p style={{ marginTop: '8px' }}>
                  Welcome to your specialist dashboard.
                </p>

                <div style={{ marginTop: '20px' }}>
                  <p>
                    <strong>Email:</strong> {currentSpecialist.email}
                  </p>
                </div>

                <div
                  style={{
                    marginTop: '25px',
                    padding: '22px',
                    background: '#ffffff',
                    borderRadius: '12px',
                  }}
                >
                  <h3 style={{ marginBottom: '10px' }}>
                    Manage your availability
                  </h3>

                  <p style={{ color: '#666', marginBottom: '18px' }}>
                    Let customers know whether you are available and,
                    if not, when you expect to return.
                  </p>

                  <p style={{ marginBottom: '10px' }}>
                    <strong>Current availability:</strong>{' '}
                    {currentSpecialist.availability}
                  </p>

                  <label
                    htmlFor="availability"
                    style={{
                      display: 'block',
                      marginBottom: '8px',
                      fontWeight: '600',
                    }}
                  >
                    Change availability
                  </label>

                  <select
                    id="availability"
                    value={selectedAvailability}
                    onChange={(e) => {
                      const value = e.target.value;

                      setSelectedAvailability(value);
                      setAvailabilityMessage('');
                      setAvailabilityError('');

                      if (value === 'Available') {
                        setEstimateDateTime('');
                        setEstimateUnknown(false);
                      }
                    }}
                    disabled={availabilitySaving}
                    style={{
                      width: '100%',
                      padding: '13px',
                      border: '1px solid #ddd',
                      borderRadius: '8px',
                      background: '#fff',
                      marginBottom: '15px',
                      boxSizing: 'border-box',
                      fontSize: '15px',
                    }}
                  >
                    <option value="Available">Available</option>
                    <option value="Busy">Busy</option>
                    <option value="Unavailable">Unavailable</option>
                  </select>

                  {selectedAvailability !== 'Available' && (
                    <div
                      style={{
                        padding: '18px',
                        background: '#f8f7fc',
                        borderRadius: '10px',
                        marginBottom: '18px',
                      }}
                    >
                      <label
                        htmlFor="estimated-availability"
                        style={{
                          display: 'block',
                          marginBottom: '10px',
                          fontWeight: '600',
                        }}
                      >
                        When do you expect to become available?
                      </label>

                      <input
                        id="estimated-availability"
                        type="datetime-local"
                        value={estimateDateTime}
                        onChange={(e) => {
                          setEstimateDateTime(e.target.value);
                          setEstimateUnknown(false);
                          setAvailabilityMessage('');
                          setAvailabilityError('');
                        }}
                        disabled={availabilitySaving || estimateUnknown}
                        style={{
                          width: '100%',
                          padding: '13px',
                          border: '1px solid #ddd',
                          borderRadius: '8px',
                          boxSizing: 'border-box',
                          fontSize: '15px',
                          background: estimateUnknown ? '#eee' : '#fff',
                        }}
                      />

                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          marginTop: '16px',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={estimateUnknown}
                          onChange={(e) => {
                            setEstimateUnknown(e.target.checked);

                            if (e.target.checked) {
                              setEstimateDateTime('');
                            }

                            setAvailabilityMessage('');
                            setAvailabilityError('');
                          }}
                          disabled={availabilitySaving}
                        />

                        I don't know yet
                      </label>

                      <p
                        style={{
                          color: '#666',
                          fontSize: '13px',
                          marginTop: '10px',
                        }}
                      >
                        You can update your estimated return time later.
                      </p>
                    </div>
                  )}

                  <button
                    onClick={handleAvailabilitySave}
                    disabled={availabilitySaving}
                    className="primary-button"
                    style={{
                      width: '100%',
                      border: 'none',
                      cursor: availabilitySaving ? 'not-allowed' : 'pointer',
                      opacity: availabilitySaving ? 0.6 : 1,
                    }}
                  >
                    {availabilitySaving
                      ? 'Saving information...'
                      : 'Save availability'}
                  </button>

                  {availabilityMessage && (
                    <p
                      style={{
                        color: '#15803d',
                        marginTop: '15px',
                        fontWeight: '600',
                      }}
                    >
                      {availabilityMessage}
                    </p>
                  )}

                  {availabilityError && (
                    <p
                      style={{
                        color: '#dc2626',
                        marginTop: '15px',
                        fontWeight: '600',
                      }}
                    >
                      {availabilityError}
                    </p>
                  )}
                </div>

                <div
                  style={{
                    marginTop: '25px',
                    padding: '22px',
                    background: '#ffffff',
                    borderRadius: '12px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '14px',
                    }}
                  >
                    <h3>Your queue</h3>

                    <button
                      type="button"
                      onClick={() => loadQueue(currentSpecialist.id)}
                      disabled={queueLoading}
                      style={{
                        padding: '8px 14px',
                        border: '1px solid #ddd',
                        borderRadius: '8px',
                        background: '#fff',
                        cursor: 'pointer',
                      }}
                    >
                      {queueLoading ? 'Refreshing...' : 'Refresh'}
                    </button>
                  </div>

                  {queueError && (
                    <p style={{ color: '#dc2626', marginBottom: '12px' }}>
                      {queueError}
                    </p>
                  )}

                  {queueLoading && queueEntries.length === 0 ? (
                    <p style={{ color: '#666' }}>Loading your queue...</p>
                  ) : queueEntries.length === 0 ? (
                    <p style={{ color: '#666' }}>
                      No customers in your queue right now.
                    </p>
                  ) : (
                    queueEntries.map((entry, index) => {
                      const serviceName =
                        services.find((s) => s.id === entry.service_id)
                          ?.name || 'Service';

                      return (
                        <div
                          key={entry.id}
                          style={{
                            padding: '14px',
                            marginBottom: '10px',
                            background:
                              entry.status === 'In Progress'
                                ? '#ecfdf5'
                                : '#f8f7fc',
                            borderRadius: '10px',
                          }}
                        >
                          <p style={{ marginBottom: '4px' }}>
                            <strong>
                              #{index + 1} {entry.customer_name}
                            </strong>
                          </p>

                          <p
                            style={{
                              color: '#666',
                              fontSize: '14px',
                              marginBottom: '10px',
                            }}
                          >
                            {serviceName} · {entry.status}
                          </p>

                          {entry.phone_number ? (
                            <p
                              style={{
                                marginBottom: '12px',
                                fontSize: '14px',
                              }}
                            >
                              <strong>Phone:</strong>{' '}
                              {entry.phone_number}
                              {' · '}
                              <a
                                href={`tel:${entry.phone_number}`}
                                style={{
                                  color: '#6d28d9',
                                  fontWeight: '600',
                                  textDecoration: 'none',
                                }}
                              >
                                Call customer
                              </a>
                            </p>
                          ) : (
                            <p
                              style={{
                                color: '#888',
                                fontSize: '13px',
                                marginBottom: '12px',
                              }}
                            >
                              Phone number unavailable
                            </p>
                          )}

                          <div
                            style={{
                              display: 'flex',
                              gap: '8px',
                              flexWrap: 'wrap',
                            }}
                          >
                            {entry.status === 'Waiting' && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateQueueStatus(entry.id, 'In Progress')
                                }
                                disabled={queueBusyId === entry.id}
                                className="primary-button"
                                style={{
                                  border: 'none',
                                  cursor: 'pointer',
                                }}
                              >
                                Start serving
                              </button>
                            )}

                            {entry.status === 'In Progress' && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateQueueStatus(entry.id, 'Completed')
                                }
                                disabled={queueBusyId === entry.id}
                                className="primary-button"
                                style={{
                                  border: 'none',
                                  cursor: 'pointer',
                                }}
                              >
                                Mark completed
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                updateQueueStatus(entry.id, 'Cancelled')
                              }
                              disabled={queueBusyId === entry.id}
                              style={{
                                padding: '10px 16px',
                                border: '1px solid #fca5a5',
                                borderRadius: '8px',
                                background: '#fff',
                                color: '#dc2626',
                                cursor: 'pointer',
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <button
                  onClick={handleLogout}
                  className="primary-button"
                  style={{
                    marginTop: '15px',
                    border: 'none',
                    cursor: 'pointer',
                  }}
                >
                  Log out
                </button>
              </>
            ) : (
              <p>
                {loginError ||
                  'Unable to load your specialist profile.'}
              </p>
            )}
          </section>
        )}

        {!isStaffPage && (
          <>
            <section className="hero">
              <div className="hero-content">
                <span className="eyebrow">
                  YOUR SALON, WITHOUT THE GUESSWORK
                </span>

                <h1>
                  Find your style.
                  <br />
                  <span>Know before you go.</span>
                </h1>

                <p>
                  Discover salon services, check your preferred specialist's
                  availability and make informed decisions before visiting.
                </p>

                <a href="#specialists" className="primary-button">
                  Check availability →
                </a>

                <div className="hero-note">
                  <span>✓</span> No appointment required
                  <span>✓</span> Availability information
                </div>
              </div>

              <div className="hero-visual">
                <div className="visual-circle">
                  <span>✂</span>
                  <strong>Your style, your time.</strong>
                  <small>Discover. Check. Visit.</small>
                </div>

                <div className="floating-card">
                  <span className="online-dot"></span>
                  Specialists at a glance
                </div>
              </div>
            </section>

            <section className="section" id="services">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">WHAT ARE YOU LOOKING FOR?</span>
                  <h2>Explore our services</h2>
                  <p>Select a service to find the right specialist.</p>
                </div>
              </div>

              <div className="service-grid">
                {services.map((service) => (
                  <button
                    className={`service-card ${
                      selectedService === service.name ? 'selected-service' : ''
                    }`}
                    key={service.id}
                    onClick={() => setSelectedService(service.name)}
                  >
                    <div className="service-icon">
                      {service.name === 'Braiding' && '💇🏽‍♀️'}
                      {service.name === 'Dreadlocks' && '✨'}
                      {service.name === 'Frontal Installation' && '💁🏽‍♀️'}
                      {service.name === 'General Hairstyling' && '✂️'}
                    </div>

                    <h3>{service.name}</h3>
                    <p>{service.description}</p>
                    <span className="service-link">Find a specialist →</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="section specialist-section" id="specialists">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">CHECK BEFORE YOU VISIT</span>

                  <h2>
                    {selectedService === 'All services'
                      ? 'Meet our specialists'
                      : `Specialists for ${selectedService}`}
                  </h2>

                  <p>See who provides your preferred service.</p>
                </div>

                <span className="live-label">
                  <span className="online-dot"></span>
                  Live availability
                </span>
              </div>

              {loading ? (
                <p>Loading salon information...</p>
              ) : error ? (
                <p>{error}</p>
              ) : (
                <>
                  <div className="filter-controls">
                    <button
                      className={`filter-button ${
                        selectedService === 'All services'
                          ? 'active-filter'
                          : ''
                      }`}
                      onClick={() => setSelectedService('All services')}
                    >
                      All specialists
                    </button>

                    <span>
                      {filteredSpecialists.length} specialist(s) found
                    </span>
                  </div>

                  <div className="specialist-grid">
                    {filteredSpecialists.length > 0 ? (
                      filteredSpecialists.map((specialist) => (
                        <article
                          className="specialist-card"
                          key={specialist.specialist_id}
                        >
                          <div className="specialist-top">
                            <div className="avatar">
                              {getInitial(specialist.specialist_name)}
                            </div>

                            <span
                              className={`status status-${(
                                specialist.availability || ''
                              ).toLowerCase()}`}
                            >
                              {specialist.availability}
                            </span>
                          </div>

                          <h3>{specialist.specialist_name}</h3>

                          <p className="specialist-services">
                            {(specialist.services || []).join(' · ')}
                          </p>

                          {specialist.availability !== 'Available' && (
                            <p
                              className="estimate-note"
                              style={{
                                margin: '10px 0',
                                padding: '10px 12px',
                                background: '#f8f7fc',
                                borderRadius: '8px',
                                fontSize: '14px',
                                color: '#555',
                              }}
                            >
                              {specialist.estimated_available_at
                                ? `Estimated available: ${formatEstimatedTime(
                                    specialist.estimated_available_at
                                  )}`
                                : 'Return time not yet known'}
                            </p>
                          )}

                          <div className="queue-info">
                            <span>Customers waiting</span>
                            <strong>
                              {specialist.waiting_count ?? 0}
                            </strong>
                          </div>

                          {specialist.availability === 'Unavailable' ? (
                            <p
                              style={{
                                marginTop: '14px',
                                textAlign: 'center',
                                color: '#888',
                                fontSize: '14px',
                              }}
                            >
                              Not accepting customers right now
                            </p>
                          ) : joinSpecialistId === specialist.specialist_id ? (
                            <div
                              style={{
                                marginTop: '14px',
                                padding: '16px',
                                background: '#f8f7fc',
                                borderRadius: '10px',
                              }}
                            >
                              {joinResult ? (
                                <>
                                  <p
                                    style={{
                                      color: '#15803d',
                                      fontWeight: '600',
                                      marginBottom: '8px',
                                    }}
                                  >
                                    You are in the queue!
                                  </p>

                                  <p style={{ marginBottom: '6px' }}>
                                    Status: <strong>Waiting</strong>
                                  </p>

                                  <p style={{ marginBottom: '14px' }}>
                                    People ahead of you:{' '}
                                    <strong>{joinResult.peopleAhead}</strong>
                                  </p>

                                  <button
                                    type="button"
                                    onClick={closeJoinForm}
                                    className="primary-button"
                                    style={{
                                      width: '100%',
                                      border: 'none',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    Done
                                  </button>
                                </>
                              ) : (
                                <form
                                  onSubmit={(e) =>
                                    handleJoinQueue(e, specialist)
                                  }
                                >
                                  <label
                                    htmlFor={`join-service-${specialist.specialist_id}`}
                                    style={{
                                      display: 'block',
                                      marginBottom: '6px',
                                      fontWeight: '600',
                                    }}
                                  >
                                    Service
                                  </label>

                                  <select
                                    id={`join-service-${specialist.specialist_id}`}
                                    value={joinServiceId}
                                    onChange={(e) =>
                                      setJoinServiceId(e.target.value)
                                    }
                                    disabled={joining}
                                    style={{
                                      width: '100%',
                                      padding: '11px',
                                      border: '1px solid #ddd',
                                      borderRadius: '8px',
                                      background: '#fff',
                                      marginBottom: '12px',
                                      boxSizing: 'border-box',
                                    }}
                                  >
                                    <option value="">Select a service</option>
                                    {(specialist.services || [])
                                      .map((name) =>
                                        services.find((s) => s.name === name)
                                      )
                                      .filter(Boolean)
                                      .map((service) => (
                                        <option
                                          key={service.id}
                                          value={service.id}
                                        >
                                          {service.name}
                                        </option>
                                      ))}
                                  </select>

                                  <label
                                    htmlFor={`join-name-${specialist.specialist_id}`}
                                    style={{
                                      display: 'block',
                                      marginBottom: '6px',
                                      fontWeight: '600',
                                    }}
                                  >
                                    Your name
                                  </label>

                                  <input
                                    id={`join-name-${specialist.specialist_id}`}
                                    type="text"
                                    value={joinName}
                                    onChange={(e) =>
                                      setJoinName(e.target.value)
                                    }
                                    placeholder="Enter your name"
                                    maxLength={50}
                                    disabled={joining}
                                    required
                                    style={{
                                      width: '100%',
                                      padding: '11px',
                                      border: '1px solid #ddd',
                                      borderRadius: '8px',
                                      marginBottom: '12px',
                                      boxSizing: 'border-box',
                                    }}
                                  />

                                  <label
                                    htmlFor={`join-phone-${specialist.specialist_id}`}
                                    style={{
                                      display: 'block',
                                      marginBottom: '6px',
                                      fontWeight: '600',
                                    }}
                                  >
                                    Mobile number
                                  </label>

                                  <input
                                    id={`join-phone-${specialist.specialist_id}`}
                                    type="tel"
                                    value={joinPhone}
                                    onChange={(e) =>
                                      setJoinPhone(e.target.value)
                                    }
                                    placeholder="e.g. 0821234567"
                                    maxLength={16}
                                    autoComplete="tel"
                                    disabled={joining}
                                    required
                                    style={{
                                      width: '100%',
                                      padding: '11px',
                                      border: '1px solid #ddd',
                                      borderRadius: '8px',
                                      marginBottom: '6px',
                                      boxSizing: 'border-box',
                                    }}
                                  />

                                  <p
                                    style={{
                                      color: '#666',
                                      fontSize: '12px',
                                      marginBottom: '12px',
                                    }}
                                  >
                                    Only the specialist will see your number,
                                    to confirm you are coming.
                                  </p>

                                  {joinError && (
                                    <p
                                      style={{
                                        color: '#dc2626',
                                        marginBottom: '12px',
                                        fontSize: '14px',
                                      }}
                                    >
                                      {joinError}
                                    </p>
                                  )}

                                  <button
                                    type="submit"
                                    disabled={joining}
                                    className="primary-button"
                                    style={{
                                      width: '100%',
                                      border: 'none',
                                      cursor: joining
                                        ? 'not-allowed'
                                        : 'pointer',
                                      opacity: joining ? 0.6 : 1,
                                    }}
                                  >
                                    {joining ? 'Joining...' : 'Join queue'}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={closeJoinForm}
                                    disabled={joining}
                                    style={{
                                      width: '100%',
                                      padding: '10px',
                                      marginTop: '8px',
                                      background: 'transparent',
                                      border: 'none',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    Cancel
                                  </button>
                                </form>
                              )}
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openJoinForm(specialist)}
                              className="primary-button"
                              style={{
                                width: '100%',
                                marginTop: '14px',
                                border: 'none',
                                cursor: 'pointer',
                              }}
                            >
                              Join queue
                            </button>
                          )}

                          <p className="update-note">
                            Information from THOBILE’S HAIR Salon
                          </p>
                        </article>
                      ))
                    ) : (
                      <p>No specialists currently provide this service.</p>
                    )}
                  </div>
                </>
              )}
            </section>

            <section className="how-section" id="how-it-works">
              <span className="eyebrow">SIMPLE AND CONVENIENT</span>
              <h2>How it works</h2>

              <div className="steps">
                <div>
                  <span>01</span>
                  <h3>Choose a service</h3>
                  <p>Find the hair service you need.</p>
                </div>

                <div>
                  <span>02</span>
                  <h3>Check availability</h3>
                  <p>See which specialists are available.</p>
                </div>

                <div>
                  <span>03</span>
                  <h3>Plan your visit</h3>
                  <p>Use the information to decide when to visit.</p>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      <footer>
        <a href="#" className="logo">
          THOBILE’S <span>HAIR Salon</span>
        </a>
        <p>Find your style. Know before you go.</p>
        <small>© 2026 THOBILE’S HAIR Salon. All rights reserved.</small>
      </footer>
    </div>
  );
}

export default App;
