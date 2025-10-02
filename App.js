import React, { useEffect, useState, useRef, createContext, useContext,} from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  Image,
  Modal,
  Switch,
  ScrollView,
  Platform,
  Dimensions,
  Animated,
  FlatList,
  Alert,
} from 'react-native';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Notifications from 'expo-notifications';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import * as Device from 'expo-device';

const Stack = createStackNavigator();

const brand = {
  red: '#D8473A',
  dark: '#121212',
  gray: '#f0f0f0',
  text: '#1b1b1b',
  card: '#ffffff',
};

const AppTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: '#ffffff',
    primary: brand.red,
    card: brand.card,
    text: brand.text,
    border: '#ddd',
  },
};

const KEYS = {
  PIN: 'firesense_pin',
  PROFILE: 'firesense_profile',
  INCIDENTS: 'firesense_incidents',
  LAST_ALERT_TS: 'firesense_last_alert_ts',
  USER_SCORE: 'firesense_user_score',
  PUSH_TOKEN: 'firesense_push_token',
  ADMIN_FLAG: 'firesense_admin_flag',
  USERS: 'firesense_users',
};

const ADMIN_PIN = '1234';
const ADMIN_EMAIL = 'admin1@gmail.com';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

/* -------------------- Toast -------------------- */
const ToastContext = createContext({ showToast: (_t, _m) => {} });
const useToast = () => useContext(ToastContext);
function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const animY = useRef(new Animated.Value(120)).current;
  const timerRef = useRef(null);

  const showToast = (type, message, duration = 3000) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToast({ type, message });
    Animated.spring(animY, { toValue: 0, useNativeDriver: true }).start();
    timerRef.current = setTimeout(() => {
      Animated.timing(animY, { toValue: 120, duration: 260, useNativeDriver: true }).start(() => {
        setToast(null);
      });
    }, duration);
  };

  const palette = {
    success: '#2e7d32',
    error: '#c62828',
    warning: '#ef6c00',
    info: '#1565c0',
  };
  const emoji = {
    success: '✅',
    error: '❌',
    warning: '⚠️',
    info: 'ℹ️',
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.toast,
            {
              transform: [{ translateY: animY }],
              backgroundColor: palette[toast.type] || palette.info,
            },
          ]}
        >
          <Text style={styles.toastText}>
            {emoji[toast.type] || emoji.info} {toast.message}
          </Text>
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
}

/* ---------------- small components ---------------- */
const Flame = () => {
  try {
    return <Image source={require('./assets/icon.png')} style={{ width: 40, height: 40 }} />;
  } catch (e) {
    return <View style={{ width: 40, height: 40 }} />;
  }
};
const BigButton = ({ title, onPress, disabled, style }) => (
  <TouchableOpacity
    onPress={disabled ? undefined : onPress}
    style={[styles.bigButton, disabled && { opacity: 0.5 }, style]}
    activeOpacity={disabled ? 1 : 0.7}
  >
    <Text style={styles.bigButtonText}>{title}</Text>
  </TouchableOpacity>
);
const Input = (props) => <TextInput {...props} placeholderTextColor={'#777'} style={[styles.input, props.style]} />;
const Pill = ({ title, onPress }) => (
  <TouchableOpacity onPress={onPress} style={styles.pill}>
    <Text style={styles.pillText}>{title}</Text>
  </TouchableOpacity>
);
const Circle = ({ children }) => <View style={styles.circle}>{children}</View>;

/* ---------------- users & incidents store ---------------- */
function useIncidentStore() {
  const [incidents, setIncidents] = useState([]);
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(KEYS.INCIDENTS);
        if (raw) setIncidents(JSON.parse(raw));
      } catch (e) {
        console.warn('Failed loading incidents', e);
      }
    })();
  }, []);

  const persist = async (next) => {
    setIncidents(next);
    await AsyncStorage.setItem(KEYS.INCIDENTS, JSON.stringify(next));
  };

  const addIncident = async (inc) => {
    const next = [inc, ...(incidents || [])];
    await persist(next);
  };
  const updateIncident = async (id, patch) => {
    const next = (incidents || []).map((i) => (i.id === id ? { ...i, ...patch } : i));
    await persist(next);
  };
  const deleteIncident = async (id) => {
    const next = (incidents || []).filter((i) => i.id !== id);
    await persist(next);
  };
  return { incidents, addIncident, updateIncident, deleteIncident };
}

function useUserStore() {
  const [users, setUsers] = useState([]);
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(KEYS.USERS);
        if (raw) setUsers(JSON.parse(raw));
      } catch (e) {
        console.warn('Failed loading users', e);
      }
    })();
  }, []);

  const persistUsers = async (next) => {
    setUsers(next);
    await AsyncStorage.setItem(KEYS.USERS, JSON.stringify(next));
  };

  const addUser = async (newUser) => {
    const nextUsers = [...(users || []), newUser];
    await persistUsers(nextUsers);
  };

  const updateUser = async (userToUpdate, updatedFields) => {
    const nextUsers = users.map((user) =>
      user.email === userToUpdate.email ? { ...user, ...updatedFields } : user
    );
    await persistUsers(nextUsers);
  };

  const deleteUser = async (userToDelete) => {
    const nextUsers = users.filter((user) => user.email !== userToDelete.email);
    await persistUsers(nextUsers);
  };

  return { users, addUser, updateUser, deleteUser };
}

/* ---------------- anti-abuse ---------------- */
async function canSendAlert(minIntervalMs = 30_000) {
  try {
    const lastRaw = await AsyncStorage.getItem(KEYS.LAST_ALERT_TS);
    const last = Number(lastRaw || '0');
    const now = Date.now();
    const allowed = now - last >= minIntervalMs;
    return { allowed, remainingMs: Math.max(1000, minIntervalMs - (now - last)) };
  } catch (e) {
    return { allowed: true, remainingMs: 0 };
  }
}
async function markAlertSent() {
  await AsyncStorage.setItem(KEYS.LAST_ALERT_TS, String(Date.now()));
  const sRaw = await AsyncStorage.getItem(KEYS.USER_SCORE);
  const s = Number(sRaw || '100');
  await AsyncStorage.setItem(KEYS.USER_SCORE, String(Math.max(0, s - 1)));
}

/* ---------------- custom back ---------------- */
function CustomBackButton({ navigation }) {
  return (
    <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
      <Ionicons name="arrow-back" size={22} color="#007BFF" />
    </TouchableOpacity>
  );
}

/* ---------------- Admin Context ---------------- */
const AdminContext = createContext({
  isAdmin: false,
  login: async (pin) => {},
  logout: async () => {},
});

function AdminProvider({ children }) {
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const flag = await AsyncStorage.getItem(KEYS.ADMIN_FLAG);
        if (flag === '1') setIsAdmin(true);
      } catch (e) {
        // ignore
      }
    })();
  }, []);

  const login = async (pin) => {
    if (pin === ADMIN_PIN) {
      setIsAdmin(true);
      await AsyncStorage.setItem(KEYS.ADMIN_FLAG, '1');
      return { ok: true };
    }
    return { ok: false };
  };

  const logout = async () => {
    setIsAdmin(false);
    await AsyncStorage.removeItem(KEYS.ADMIN_FLAG);
  };

  return <AdminContext.Provider value={{ isAdmin, login, logout }}>{children}</AdminContext.Provider>;
}

/* -------------------- Screens ---------------- */
function WelcomeScreen({ navigation }) {
  const { showToast } = useToast();

  return (
    <View style={styles.center}>
      <Flame />
      <Text style={styles.appTitle}>FIRE SENSE</Text>
      <View style={{ height: 24 }} />
      <View style={{ flexDirection: 'row', gap: 16 }}>
        <Pill
          title={'LOG IN'}
          onPress={() => navigation.navigate('Login')}
        />
      </View>
      <View style={{ height: 20 }} />
      <TouchableOpacity
        onPress={() => navigation.navigate('Register')}
        style={styles.linkBtn}
      >
        <Text style={styles.link}>REGISTER HERE</Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() =>
          showToast('info', 'Email: support@firesense.app\nPhone: +63 900 000 0000')
        }
      >
        <Text style={[styles.link, { textDecorationLine: 'underline' }]}>
          CONTACT US IF YOU HAVE CONCERNS
        </Text>
      </TouchableOpacity>
    </View>
  );
}

function RegisterScreen({ navigation }) {
  const { showToast } = useToast();
  const { addUser } = useUserStore();
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [email2, setEmail2] = useState('');
  const [contact, setContact] = useState('');
  const [agree, setAgree] = useState(false);
  const [dob, setDob] = useState('');
  const [idUri, setIdUri] = useState(null);
  const [showTerms, setShowTerms] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);

  const pickId = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      return showToast('warning', 'Gallery access is required to upload ID');
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });
    if (!res.canceled) {
      setIdUri(res.assets[0].uri);
      showToast('success', 'ID image selected');
    }
  };

  const doRegister = async () => {
    if (!password || password.length < 4) return showToast('error', 'Password must be at least 4 characters');
    if (!email) return showToast('warning', 'Please enter your email');
    if (!email.includes('@')) return showToast('error', 'Please enter a valid email');
    if (!email2) return showToast('warning', 'Please confirm your email');
    if (email !== email2) return showToast('error', 'Emails do not match');
    if (!contact) return showToast('warning', 'Please enter your contact number');
    if (contact.length < 7) return showToast('error', 'Please enter a valid contact number');
    if (!dob) return showToast('warning', 'Enter date of birth in YYYY-MM-DD');
    const dobDate = new Date(dob);
    if (isNaN(dobDate.getTime())) return showToast('error', 'Date of birth format must be YYYY-MM-DD');
    const age = Math.floor((Date.now() - dobDate.getTime()) / 31557600000);
    if (age < 18) return showToast('error', 'You must be 18 or older to register');
    if (!idUri) return showToast('warning', 'Please upload a valid government ID');
    if (!termsAccepted) return showToast('error', 'You must accept the Terms & Policy');

    const profile = { email, password, contact, dob, idUri, device: Device.osName || 'unknown' };
    await addUser(profile);
    await AsyncStorage.setItem(KEYS.PROFILE, JSON.stringify(profile));
    await AsyncStorage.setItem(KEYS.USER_SCORE, '100');
    await AsyncStorage.setItem('firesense_logged_in', email);

    showToast('success', 'Registration complete');
    navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
  };

  const isFormValid = password && email && email2 && contact && dob && termsAccepted;

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 100 }}>
      <Text style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 20 }}>REGISTRATION FORM</Text>
      <Text>EMAIL ADDRESS</Text>
      <Input autoCapitalize="none" value={email} onChangeText={setEmail} style={{ marginBottom: 10 }} />
      <Text>CONFIRM EMAIL ADDRESS</Text>
      <Input autoCapitalize="none" value={email2} onChangeText={setEmail2} style={{ marginBottom: 10 }} />
       <Text>PASSWORD</Text>
      <Input secureTextEntry value={password} onChangeText={setPassword} style={{ marginBottom: 10 }} />
      <Text>CONTACT NUMBER</Text>
      <Input keyboardType="phone-pad" value={contact} onChangeText={setContact} style={{ marginBottom: 10 }} />
      <Text>DATE OF BIRTH (YYYY-MM-DD)</Text>
      <Input value={dob} onChangeText={setDob} placeholder="2000-01-01" style={{ marginBottom: 20 }} />
      <TouchableOpacity onPress={pickId} style={{ marginBottom: 20, padding: 14, backgroundColor: '#f2f2f2', borderRadius: 10, alignItems: 'center' }}>
        <Text style={{ fontWeight: '600' }}>UPLOAD GOV ID (IMAGE)</Text>
      </TouchableOpacity>
      {idUri ? <Image source={{ uri: idUri }} style={{ height: 55, marginBottom: 20, borderRadius: 5, width: '50%' }} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 20 }}>
        <Switch
          value={agree}
          onValueChange={(val) => {
            setAgree(val);
            if (val) setShowTerms(true);
          }}
        />
        <Text style={{ marginLeft: 8, fontSize: 13 }}>I AGREE TO THE TERMS AND POLICY</Text>
      </View>
      <Modal visible={showTerms} animationType="slide" transparent={true} onRequestClose={() => setShowTerms(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' }}>
          <View style={{ height: '50%', backgroundColor: 'white', borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 20 }}>
            <Text style={{ fontWeight: 'bold', fontSize: 16, marginBottom: 12 }}>Terms & Policies</Text>
            <ScrollView>
              <Text style={{ fontSize: 13, color: '#333', lineHeight: 20 }}>
                1. You must be at least 18 years old to register.{'\n\n'}
                2. Reports must be truthful. False reports may result in suspension/legal action.{'\n\n'}
                3. Location, media, and device info may be collected for verification.{'\n\n'}
                4. Data is stored securely and shared only with responders.{'\n\n'}
                5. Misuse undermines public safety and will not be tolerated.
              </Text>
            </ScrollView>
            <TouchableOpacity
              onPress={() => {
                setShowTerms(false);
                setTermsAccepted(true);
                if (!agree) setAgree(true);
              }}
              style={{ marginTop: 16, backgroundColor: '#007bff', padding: 12, borderRadius: 8, alignItems: 'center' }}
            >
              <Text style={{ color: 'white', fontWeight: 'bold' }}>OK</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      <BigButton title={'REGISTER'} onPress={doRegister} disabled={!isFormValid} />
      <TouchableOpacity onPress={() => navigation.goBack()} style={{ marginTop: 12, alignSelf: 'center' }}>
        <Text style={{ color: '#007BFF', fontSize: 16 }}>Back</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

function LoginScreen({ navigation }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [loginAttempts, setLoginAttempts] = useState(0);
  const [isLocked, setIsLocked] = useState(false);
  const [lockoutTime, setLockoutTime] = useState(0);
  const { showToast } = useToast();
  const { users } = useUserStore();
  const { login: adminLogin } = useContext(AdminContext);

 useEffect(() => {
    let interval;
    if (isLocked && lockoutTime > 0) {
      interval = setInterval(() => {
        setLockoutTime((prev) => {
          if (prev <= 1) {
            setIsLocked(false);
            setLoginAttempts(0);
            showToast('info', 'You can now try logging in again');
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isLocked, lockoutTime]);

  const handleLogin = async () => {
    if (isLocked) {
      showToast('warning', `Too many attempts. Wait ${lockoutTime}s`);
      return;
    }

    if (email === 'admin1@gmail.com' && password === 'admintest') {
      const adminResult = await adminLogin(ADMIN_PIN);
      if (adminResult.ok) {
        await AsyncStorage.setItem('firesense_logged_in', email);
        setLoginAttempts(0);
        showToast('success', 'Admin login successful');
        navigation.reset({ index: 0, routes: [{ name: 'AdminHome' }] });
      } else {
        showToast('error', 'Admin login failed');
        handleFailedAttempt();
      }
      return;
    }

    const user = users.find(u => u.email === email && u.password === password);
    if (user) {
      await AsyncStorage.setItem('firesense_logged_in', email);
      setLoginAttempts(0);
      showToast('success', 'Login successful');
      navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
    } else {
      handleFailedAttempt();
      setPassword('');
    }
  };

  const handleFailedAttempt = () => {
    const newAttempts = loginAttempts + 1;
    setLoginAttempts(newAttempts);
    
    if (newAttempts >= 3) {
      setIsLocked(true);npx
      setLockoutTime(60);
      showToast('error', ' Too many failed attemps. Wait for 60');
    } else {
      showToast('error', `Invalid Credentials. ${3 - newAttempts} attemps remaining`);
    }
  };

  const handleForgotPassword = () => {
    if (!resetEmail) {
      showToast('warning', 'Please enter your email address');
      return;
    }
    const user = users.find(u => u.email === resetEmail);
    if (user) {
      showToast('info', 'Password reset instructions sent to your email (simulated)');
      setShowForgotPassword(false);
      setResetEmail('');
    } else {
      showToast('error', 'Email address not found');
    }
  };

  return (
    <View style={styles.center}>
      <CustomBackButton navigation={navigation} />
      <Flame />
      <Text style={styles.appTitle}>FIRE SENSE</Text>
      <Text style={styles.subtitle}>LOGIN</Text>
      <Input autoCapitalize="none" placeholder="Email" value={email} onChangeText={setEmail} style={{ marginBottom: 10 }} />
      <Input secureTextEntry placeholder="Password" value={password} onChangeText={setPassword} style={{ marginBottom: 20 }} />
      <BigButton title={'LOG IN'} onPress={handleLogin} />
      
      <TouchableOpacity onPress={() => setShowForgotPassword(true)} style={{ marginTop: 15 }}>
        <Text style={[styles.link, { fontSize: 14 }]}>Forgot Password?</Text>
      </TouchableOpacity>

      <Modal visible={showForgotPassword} animationType="slide" transparent={true} onRequestClose={() => setShowForgotPassword(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>FORGOT PASSWORD</Text>
            <Text style={{ marginBottom: 16, textAlign: 'center', color: '#666' }}>
              Enter your email address and we'll send you password reset instructions.
            </Text>
            <Input 
              autoCapitalize="none" 
              placeholder="Enter your email" 
              value={resetEmail} 
              onChangeText={setResetEmail} 
              style={{ marginBottom: 20 }} 
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity 
                onPress={() => setShowForgotPassword(false)}
                style={[styles.bigButton, { backgroundColor: '#666', flex: 1 }]}
              >
                <Text style={styles.bigButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                onPress={handleForgotPassword}
                style={[styles.bigButton, { flex: 1 }]}
              >
                <Text style={styles.bigButtonText}>Send Reset</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function HomeScreen({ navigation }) {
  const store = useIncidentStore();
  const [menu, setMenu] = useState(false);
  const [attachment, setAttachment] = useState(null);
  const [location, setLocation] = useState(null);
  const [verified, setVerified] = useState(false);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState('');
  const [pushToken, setPushToken] = useState(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const { showToast } = useToast();
  

  useEffect(() => {
    (async () => {
      try {
        const { status: existing } = await Notifications.getPermissionsAsync();
        let finalStatus = existing;
        if (existing !== 'granted') {
          const { status } = await Notifications.requestPermissionsAsync();
          finalStatus = status;
        }
        if (finalStatus === 'granted') {
          const token = (await Notifications.getExpoPushTokenAsync()).data;
          setPushToken(token);
          await AsyncStorage.setItem(KEYS.PUSH_TOKEN, token);
        }
      } catch (e) {
        console.warn('Notif error', e);
      }
    })();
  }, []);

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') return showToast('warning', 'Gallery access is required');
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.All, quality: 0.7 });
    if (!res.canceled) {
      setAttachment(res.assets[0].uri);
      showToast('success', 'Evidence uploaded successfully');
    }
  };

  const verifyLocation = async () => {
    setVerified(true);
    showToast('info', 'Verification complete (no location required)');
  };

  async function uploadMediaPlaceholder(uri) {
    if (!uri) return null;
    return uri;
  }

  const sendAlert = async () => {
    if (sending) return;
    const gate = await canSendAlert(60_000);
    if (!gate.allowed) return showToast('warning', `Please wait ${Math.ceil(gate.remainingMs / 1000)}s`);
    if (!verified) return showToast('warning', 'Please verify first');

    setSending(true);
    try {
      const mediaUrl = await uploadMediaPlaceholder(attachment);
      const incident = {
        id: Date.now().toString(),
        type: 'FIRE INCIDENT',
        coords: null,
        when: new Date().toISOString(),
        note,
        media: mediaUrl,
        device: Device.osName || 'unknown',
        status: 'pending',
      };

      await store.addIncident(incident);
      await markAlertSent();

      if (pushToken) {
        Notifications.scheduleNotificationAsync({
          content: {
            title: 'Alert Sent',
            body: 'Your incident has been logged (simulated).',
          },
          trigger: null,
        });
      }

      showToast('success', 'CACAG notified (simulated). Incident logged.');
      setAttachment(null);
      setNote('');
    } catch (e) {
      console.warn(e);
      showToast('error', `Failed to send alert: ${e?.message || String(e)}`);
    } finally {
      setSending(false);
    }
  };

  const handleLogout = async () => {
    setMenu(false);
    setShowLogoutConfirm(false);
    await AsyncStorage.removeItem('firesense_logged_in');
    showToast('info', 'Logged out successfully');
    navigation.reset({ index: 0, routes: [{ name: 'Welcome' }] });
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.topbar}>
        <TouchableOpacity onPress={() => setMenu(true)}>
          <Text style={{ fontSize: 26 }}>☰</Text>
        </TouchableOpacity>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Flame />
          <Text style={{ fontSize: 22, fontWeight: '800' }}>FIRE SENSE</Text>
        </View>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={styles.centerSection}>
        <Circle>
          <TouchableOpacity onPress={sendAlert} style={{ alignItems: 'center' }}>
            <Text style={{ color: 'white', fontWeight: '800', fontSize: 14, textAlign: 'center' }}>SEND ALERT</Text>
          </TouchableOpacity>
        </Circle>
        <Text style={{ fontSize: 12, marginTop: 8, textAlign: 'center', paddingHorizontal: 20, color: '#666' }}>
          TAP TO AUTOMATICALLY NOTIFY CACAG
        </Text>

        <View style={{ alignSelf: 'stretch', paddingHorizontal: 24, marginTop: 18 }}>
          <Text style={styles.sectionTitle}>UPLOAD EVIDENCE</Text>
          <View style={{ alignItems: 'flex-start', marginBottom: 12 }}>
            <Pill title={'UPLOAD ATTACHMENT'} onPress={pickImage} />
          </View>
          <View style={[styles.uploadBox, attachment && { justifyContent: 'flex-start', padding: 18 }]}>
            {attachment ? <Image source={{ uri: attachment }} style={{ width: '100%', height: '150%', borderRadius: 6 }} resizeMode="cover" /> : <Text style={{ fontSize: 36, color: '#999' }}>＋</Text>}
          </View>
        </View>

        <View style={{ alignSelf: 'stretch', paddingHorizontal: 24, marginTop: 16 }}>
          <Text style={styles.sectionTitle}>VERIFY LOCATION</Text>
          <View style={styles.mapBox}>
            {location ? (
              <View style={{ alignItems: 'center' }}>
                <Text style={{ fontSize: 24, marginBottom: 4 }}>📍</Text>
                <Text style={{ fontSize: 12, textAlign: 'center', color: '#333' }}>Location Verified</Text>
                <Text style={{ fontSize: 10, textAlign: 'center', color: '#666', marginTop: 2 }}>
                  Lat: {location.latitude.toFixed(4)}, Lng: {location.longitude.toFixed(4)}
                </Text>
              </View>
            ) : (
              <View style={{ alignItems: 'center' }}>
                <Text style={{ fontSize: 32, marginBottom: 4 }}>🗺️</Text>
                <Text style={{ fontSize: 12, color: '#666' }}>Tap verify to capture location</Text>
              </View>
            )}
          </View>
          <BigButton title={verified ? 'LOCATION VERIFIED ✓' : 'VERIFY'} onPress={verifyLocation} />
        </View>

        <View style={{ alignSelf: 'stretch', paddingHorizontal: 24, marginTop: 16 }}>
          <Text style={{ fontWeight: '800', marginBottom: 6 }}>SHORT NOTE (OPTIONAL)</Text>
          <TextInput value={note} onChangeText={setNote} placeholder="Short description" style={{ borderWidth: 1, padding: 8, borderRadius: 6 }} />
        </View>

        <View style={{ width: '70%', marginTop: 12 }}>
          <BigButton title={'INCIDENT LOGS'} onPress={() => navigation.navigate('IncidentLogs')} />
          <View style={{ height: 5 }} />
        </View>
      </ScrollView>

      <Modal visible={menu} animationType="slide" transparent>
        <View style={styles.menuCover}>
          <View style={styles.menu}>
            <View style={styles.menuRow}>
              <Switch value={true} onValueChange={() => {}} />
              <Text style={styles.menuText}>ON NOTIFICATIONS</Text>
            </View>
            <View style={styles.menuRow}>
              <Switch value={true} onValueChange={() => {}} />
              <Text style={styles.menuText}>ENABLE SOUNDS</Text>
            </View>
            <View style={styles.menuRow}>
              <Switch value={false} onValueChange={() => {}} />
              <Text style={styles.menuText}>DARK MODE</Text>
            </View>
            <View style={{ height: 14 }} />
            <Pill
              title={'INCIDENT LOGS'}
              onPress={() => {
                setMenu(false);
                setTimeout(() => navigation.navigate('IncidentLogs'), 200);
              }}
            />
            <View style={{ height: 14 }} />
            <Pill
              title={'LOGOUT'}
              onPress={() => {
                setMenu(false);
                setShowLogoutConfirm(true);
              }}
            />
            <View style={{ height: 14 }} />
            <BigButton title="Close" onPress={() => setMenu(false)} />
          </View>
        </View>
      </Modal>

      <Modal visible={showLogoutConfirm} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>CONFIRM LOGOUT</Text>
            <Text style={{ textAlign: 'center', marginBottom: 20, color: '#666' }}>
              Are you sure you want to log out of Fire Sense?
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity 
                onPress={() => setShowLogoutConfirm(false)}
                style={[styles.bigButton, { backgroundColor: '#666', flex: 1 }]}
              >
                <Text style={styles.bigButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                onPress={handleLogout}
                style={[styles.bigButton, { flex: 1 }]}
              >
                <Text style={styles.bigButtonText}>Logout</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <StatusBar style="dark" />
      <View style={styles.footerNav}>
        <TouchableOpacity onPress={() => navigation.navigate('Home')} style={styles.footerButton}>
          <Ionicons name="home" size={24} color="#007BFF" />
          <Text style={styles.footerText}>Home</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function IncidentLogsScreen({ navigation }) {
  const { incidents } = useIncidentStore();
  return (
    <View style={{ flex: 1, padding: 16, paddingBottom: 90 }}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color={brand.text} />
        </TouchableOpacity>
        <Text style={{ fontSize: 22, fontWeight: '800' }}>INCIDENT LOGS</Text>
        <View style={{ width: 24 }} />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 16 }}>
        {incidents.length === 0 && (
          <View style={styles.center}>
            <Text style={{ fontSize: 16, color: '#666' }}>No incidents reported yet.</Text>
          </View>
        )}
        {incidents.map((inc) => (
          <View key={inc.id} style={styles.logCard}>
            <Text style={styles.logTitle}>Report ID: {inc.id.slice(-6)}</Text>
            <Text style={styles.logTimestamp}>{new Date(inc.when).toLocaleString()}</Text>
            <Text style={styles.logDetails}>{inc.note || 'No description provided.'}</Text>
            {inc.media && (
              <Image source={{ uri: inc.media }} style={styles.logImage} />
            )}
            <View style={[styles.logStatus, { backgroundColor: inc.status === 'responded' ? '#4CAF50' : inc.status === 'rejected' ? brand.red : '#FFC107' }]}>
              <Text style={styles.logStatusText}>
                {inc.status.toUpperCase()}
              </Text>
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function AdminLogin({ navigation }) {
  const { showToast } = useToast();
  const [pin, setPin] = useState('');
  const { login } = useContext(AdminContext);

  const handleLogin = async () => {
    if (!pin || pin.length !== 4) {
      showToast('warning', 'Enter 4-digit admin PIN');
      return;
    }
    const res = await login(pin);
    if (res.ok) {
      showToast('success', 'Admin logged in');
      navigation.reset({ index: 0, routes: [{ name: 'AdminHome' }] });
    } else {
      showToast('error', 'Invalid admin PIN');
      setPin('');
    }
  };

  return (
    <View style={styles.center}>
      <CustomBackButton navigation={navigation} />
      <Flame />
      <Text style={styles.appTitle}>ADMIN LOGIN</Text>
      <TextInput
        style={styles.pinInput}
        placeholder="••••"
        value={pin}
        onChangeText={setPin}
        keyboardType="numeric"
        secureTextEntry
        maxLength={4}
      />
      <BigButton title="LOG IN AS ADMIN" onPress={handleLogin} />
    </View>
  );
}

function UsersScreen({ navigation }) {
  const { users, updateUser, deleteUser } = useUserStore();
  const { showToast } = useToast();
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [confirmDeleteModal, setConfirmDeleteModal] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [editedEmail, setEditedEmail] = useState('');
  const [editedContact, setEditedContact] = useState('');
  const [editedDob, setEditedDob] = useState('');

  const openEditModal = (user) => {
    setCurrentUser(user);
    setEditedEmail(user.email);
    setEditedContact(user.contact);
    setEditedDob(user.dob);
    setEditModalVisible(true);
  };

  const handleUpdateUser = async () => {
    if (!editedEmail || !editedContact || !editedDob) {
      showToast('warning', 'All fields are required.');
      return;
    }
    await updateUser(currentUser, { email: editedEmail, contact: editedContact, dob: editedDob });
    setEditModalVisible(false);
    showToast('success', 'User updated successfully!');
  };

  const openDeleteConfirm = () => {
    setEditModalVisible(false);
    setConfirmDeleteModal(true);
  };

  const confirmDelete = async () => {
    if (currentUser) {
      await deleteUser(currentUser);
      showToast('success', 'User successfully deleted');
      setConfirmDeleteModal(false);
      setCurrentUser(null);
    }
  };

  const renderUser = ({ item }) => (
    <View style={styles.userCard}>
      <Ionicons name="person-circle" size={40} color={brand.text} />
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={styles.userCardTitle}>{item.email}</Text>
        <Text style={styles.userCardSubtitle}>{item.contact}</Text>
        <Text style={styles.userCardSubtitle}>DOB: {item.dob}</Text>
      </View>
      <TouchableOpacity onPress={() => openEditModal(item)}>
        <Ionicons name="ellipsis-vertical" size={24} color={brand.text} />
      </TouchableOpacity>
    </View>
  );

  return (
    <View style={{ flex: 1, padding: 16 }}>
       {/* 🔙 Back Button at Upper Left */}
      <TouchableOpacity
        onPress={() => navigation.goBack()}
        style={{
          flexDirection: "row",
          alignItems: "center",
          marginBottom: 10,
        }}
      >
        <Ionicons name="arrow-back" size={24} color="#007BFF" />
        <Text style={{ color: "#007BFF", fontSize: 16, marginLeft: 4 }}>
          Back
        </Text>
      </TouchableOpacity>

      <Text style={{ fontSize: 24, fontWeight: 'bold', marginBottom: 16 }}>REGISTERED USERS</Text>
      {users.length === 0 ? (
        <View style={styles.center}>
          <Text style={{ fontSize: 16, color: '#666' }}>No users have registered yet.</Text>
        </View>
      ) : (
        <FlatList
          data={users}
          renderItem={renderUser}
          keyExtractor={(item, index) => `${item.email}-${index}`}
          contentContainerStyle={{ paddingBottom: 100 }}
        />
      )}

      {currentUser && (
        <Modal
          visible={editModalVisible}
          animationType="slide"
          transparent={true}
          onRequestClose={() => setEditModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>EDIT USER</Text>
              <Text>Email</Text>
              <Input value={editedEmail} onChangeText={setEditedEmail} style={styles.modalInput} />
              <Text>Contact</Text>
              <Input value={editedContact} onChangeText={setEditedContact} keyboardType="phone-pad" style={styles.modalInput} />
              <Text>Date of Birth</Text>
              <Input value={editedDob} onChangeText={setEditedDob} placeholder="YYYY-MM-DD" style={styles.modalInput} />
              <View style={styles.modalButtons}>
                <BigButton title="UPDATE" onPress={handleUpdateUser} style={{ flex: 1, marginHorizontal: 4 }} />
                <BigButton
                  title="DELETE"
                  onPress={openDeleteConfirm}
                  style={{ flex: 1, marginHorizontal: 4, backgroundColor: '#c62828' }}
                />
              </View>
              <TouchableOpacity onPress={() => setEditModalVisible(false)} style={{ marginTop: 12 }}>
                <Text style={{ color: '#007BFF', textAlign: 'center' }}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      )}

      {currentUser && (
        <Modal visible={confirmDeleteModal} animationType="fade" transparent onRequestClose={() => setConfirmDeleteModal(false)}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>⚠️ CONFIRM DELETE</Text>
              <Text style={{ textAlign: 'center', marginBottom: 10, color: '#666' }}>
                Are you sure you want to delete this user?
              </Text>
              <Text style={{ textAlign: 'center', marginBottom: 20, fontSize: 14, fontWeight: 'bold', color: brand.text }}>
                {currentUser.email}
              </Text>
              <Text style={{ textAlign: 'center', marginBottom: 20, fontSize: 12, color: '#c62828' }}>
                This action cannot be undone.
              </Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity 
                  onPress={() => {
                    setConfirmDeleteModal(false);
                    setEditModalVisible(true);
                  }}
                  style={[styles.bigButton, { backgroundColor: '#666', flex: 1 }]}
                >
                  <Text style={styles.bigButtonText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  onPress={confirmDelete}
                  style={[styles.bigButton, { backgroundColor: '#c62828', flex: 1 }]}
                >
                  <Text style={styles.bigButtonText}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

function AlertsScreen({ navigation }) {
  const { incidents, updateIncident } = useIncidentStore();
  const { showToast } = useToast();
  const [confirmRejectModal, setConfirmRejectModal] = useState(false);
  const [selectedAlert, setSelectedAlert] = useState(null);
  const pendingAlerts = incidents.filter(i => i.status === 'pending' || i.status === 'verified');

  const handleRespond = (id) => {
    updateIncident(id, { status: 'responded', respondedAt: new Date().toISOString(), respondedBy: ADMIN_EMAIL });
    showToast('success', 'Incident marked as responded');
  };

  const handleVerify = (id) => {
    updateIncident(id, { status: 'verified', verifiedAt: new Date().toISOString(), verifiedBy: ADMIN_EMAIL });
    showToast('success', 'Incident marked as verified');
  };

  const openRejectConfirm = (alert) => {
    setSelectedAlert(alert);
    setConfirmRejectModal(true);
  };

  const confirmReject = () => {
    if (selectedAlert) {
      updateIncident(selectedAlert.id, { 
        status: 'rejected', 
        rejectedAt: new Date().toISOString(),
        rejectedBy: ADMIN_EMAIL 
      });
      showToast('info', 'Incident marked as rejected');
    }
    setConfirmRejectModal(false);
    setSelectedAlert(null);
  };
  
  const renderAlert = ({ item }) => (
    <View style={styles.alertCard}>
      {item.media && <Image source={{ uri: item.media }} style={styles.alertImage} />}
      <View style={styles.alertDetails}>
        <Text style={styles.alertStatus}>Alert ID: {item.id.slice(-8)}</Text>
        <Text style={styles.alertStatus}>Status: {item.status.toUpperCase()}</Text>
        <Text style={styles.alertText}>{item.note || 'No description provided.'}</Text>
        <Text style={styles.alertTimestamp}>{new Date(item.when).toLocaleString()}</Text>
      </View>
      <View style={styles.alertActions}>
        {item.status !== 'responded' && (
          <>
            <TouchableOpacity onPress={() => handleRespond(item.id)} style={[styles.actionButton, { backgroundColor: brand.red }]}>
              <Text style={styles.actionButtonText}>RESPOND</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => handleVerify(item.id)} style={[styles.actionButton, { backgroundColor: '#33A532' }]}>
              <Text style={styles.actionButtonText}>VERIFY</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => openRejectConfirm(item)} style={[styles.actionButton, { backgroundColor: '#FF8800' }]}>
              <Text style={styles.actionButtonText}>REJECT</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, padding: 16 }}>
      {/* 🔙 Back Button at Upper Left */}
      <TouchableOpacity
        onPress={() => navigation.goBack()}
        style={{
          flexDirection: "row",
          alignItems: "center",
          marginBottom: 10,
        }}
      >
        <Ionicons name="arrow-back" size={24} color="#007BFF" />
        <Text style={{ color: "#007BFF", fontSize: 16, marginLeft: 4 }}>
          Back
        </Text>
      </TouchableOpacity>

      <Text style={{ fontSize: 24, fontWeight: 'bold', marginBottom: 16 }}>PENDING ALERTS</Text>
      {pendingAlerts.length === 0 ? (
        <View style={styles.center}>
          <Text style={{ fontSize: 16, color: '#666' }}>No new alerts to review.</Text>
        </View>
      ) : (
        <FlatList
          data={pendingAlerts}
          renderItem={renderAlert}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: 100 }}
        />
      )}

      <Modal visible={confirmRejectModal} animationType="fade" transparent onRequestClose={() => setConfirmRejectModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>⚠️ CONFIRM REJECTION</Text>
            {selectedAlert && (
              <>
                <Text style={{ textAlign: 'center', marginBottom: 10, color: '#666' }}>
                  Are you sure you want to reject this alert?
                </Text>
                <Text style={{ textAlign: 'center', marginBottom: 20, fontSize: 12, color: '#999' }}>
                  Alert ID: {selectedAlert.id.slice(-8)}{'\n'}
                  Reported: {new Date(selectedAlert.when).toLocaleString()}
                </Text>
              </>
            )}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity 
                onPress={() => setConfirmRejectModal(false)}
                style={[styles.bigButton, { backgroundColor: '#666', flex: 1 }]}
              >
                <Text style={styles.bigButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                onPress={confirmReject}
                style={[styles.bigButton, { backgroundColor: '#FF8800', flex: 1 }]}
              >
                <Text style={styles.bigButtonText}>Reject</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function AlertHistoryScreen({ navigation }) {
  const { incidents, updateIncident } = useIncidentStore();
  const { showToast } = useToast();
  const [confirmUndoModal, setConfirmUndoModal] = useState(false);
  const [selectedAlert, setSelectedAlert] = useState(null);

  const getStatusColor = (status) => {
    switch (status) {
      case "responded":
        return "#4CAF50";
      case "rejected":
        return "#c62828";
      case "verified":
        return "#1976D2";
      case "pending":
        return "#FFC107";
      default:
        return "#999";
    }
  };

  const openUndoConfirm = (alert) => {
    setSelectedAlert(alert);
    setConfirmUndoModal(true);
  };

  const confirmUndo = () => {
    if (selectedAlert) {
      updateIncident(selectedAlert.id, {
        status: "pending",
        rejectedAt: null,
        rejectedBy: null,
        restoredAt: new Date().toISOString(),
        restoredBy: ADMIN_EMAIL,
      });
      showToast("success", "Alert restored to pending status");
    }
    setConfirmUndoModal(false);
    setSelectedAlert(null);
  };

  const renderHistoryItem = ({ item }) => (
    <View
      style={[
        styles.historyCard,
        { borderLeftColor: getStatusColor(item.status) },
      ]}
    >
      <View style={styles.historyHeader}>
        <Text style={styles.historyId}>Alert #{item.id.slice(-8)}</Text>
        <View
          style={[
            styles.historyStatusBadge,
            { backgroundColor: getStatusColor(item.status) },
          ]}
        >
          <Text style={styles.historyStatusText}>
            {item.status.toUpperCase()}
          </Text>
        </View>
      </View>

      {item.media && (
        <Image source={{ uri: item.media }} style={styles.historyImage} />
      )}

      <Text style={styles.historyNote}>
        {item.note || "No description provided."}
      </Text>
      <Text style={styles.historyTimestamp}>
        Reported: {new Date(item.when).toLocaleString()}
      </Text>

      {item.rejectedAt && (
        <>
          <Text style={styles.historyMetadata}>
            Rejected: {new Date(item.rejectedAt).toLocaleString()}
          </Text>
          <Text style={styles.historyMetadata}>By: {item.rejectedBy}</Text>
        </>
      )}

      {item.respondedAt && (
        <>
          <Text style={styles.historyMetadata}>
            Responded: {new Date(item.respondedAt).toLocaleString()}
          </Text>
          <Text style={styles.historyMetadata}>By: {item.respondedBy}</Text>
        </>
      )}

      {item.verifiedAt && (
        <>
          <Text style={styles.historyMetadata}>
            Verified: {new Date(item.verifiedAt).toLocaleString()}
          </Text>
          <Text style={styles.historyMetadata}>By: {item.verifiedBy}</Text>
        </>
      )}

      {item.status === "rejected" && (
        <TouchableOpacity
          onPress={() => openUndoConfirm(item)}
          style={[styles.actionButton, { backgroundColor: "#1976D2", marginTop: 12 }]}
        >
          <Text style={styles.actionButtonText}>↩️ UNDO REJECT</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  const { width, height } = Dimensions.get("window");

  const stats = {
    total: incidents.length,
    pending: incidents.filter((i) => i.status === "pending").length,
    verified: incidents.filter((i) => i.status === "verified").length,
    responded: incidents.filter((i) => i.status === "responded").length,
    rejected: incidents.filter((i) => i.status === "rejected").length,
  };

  return (
    <View style={{ flex: 1, padding: 16 }}>
      {/* 🔙 Back Button at Upper Left */}
      <TouchableOpacity
        onPress={() => navigation.goBack()}
        style={{
          flexDirection: "row",
          alignItems: "center",
          marginBottom: 10,
        }}
      >
        <Ionicons name="arrow-back" size={24} color="#007BFF" />
        <Text style={{ color: "#007BFF", fontSize: 16, marginLeft: 4 }}>
          Back
        </Text>
      </TouchableOpacity>

      <Text style={{ fontSize: 24, fontWeight: "bold", marginBottom: 16 }}>
        ALERT HISTORY
      </Text>

      <View style={styles.statsContainer}>
        <View style={styles.statItem}>
          <Text style={styles.statNumber}>{stats.total}</Text>
          <Text style={styles.statLabel}>Total</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={[styles.statNumber, { color: "#FFC107" }]}>
            {stats.pending}
          </Text>
          <Text style={styles.statLabel}>Pending</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={[styles.statNumber, { color: "#1976D2" }]}>
            {stats.verified}
          </Text>
          <Text style={styles.statLabel}>Verified</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={[styles.statNumber, { color: "#4CAF50" }]}>
            {stats.responded}
          </Text>
          <Text style={styles.statLabel}>Responded</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={[styles.statNumber, { color: "#c62828" }]}>
            {stats.rejected}
          </Text>
          <Text style={styles.statLabel}>Rejected</Text>
        </View>
      </View>

      {incidents.length === 0 ? (
        <View style={styles.center}>
          <Text style={{ fontSize: 16, color: "#666" }}>
            No alerts in history.
          </Text>
        </View>
      ) : (
        <FlatList
          data={incidents}
          renderItem={renderHistoryItem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: 100 }}
        />
      )}

      {/* ✅ Removed the old "Back to Admin Dashboard" at bottom */}
      
      {/* Undo Modal */}
      <Modal
        visible={confirmUndoModal}
        animationType="fade"
        transparent
        onRequestClose={() => setConfirmUndoModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>↩️ UNDO REJECTION</Text>
            {selectedAlert && (
              <>
                <Text
                  style={{ textAlign: "center", marginBottom: 10, color: "#666" }}
                >
                  Restore this alert to pending status?
                </Text>
                <Text
                  style={{
                    textAlign: "center",
                    marginBottom: 20,
                    fontSize: 12,
                    color: "#999",
                  }}
                >
                  Alert ID: {selectedAlert.id.slice(-8)}
                  {"\n"}
                  Originally rejected:{" "}
                  {selectedAlert.rejectedAt
                    ? new Date(selectedAlert.rejectedAt).toLocaleString()
                    : "N/A"}
                </Text>
              </>
            )}
            <View style={{ flexDirection: "row", gap: 10 }}>
              <TouchableOpacity
                onPress={() => setConfirmUndoModal(false)}
                style={[styles.bigButton, { backgroundColor: "#666", flex: 1 }]}
              >
                <Text style={styles.bigButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={confirmUndo}
                style={[styles.bigButton, { backgroundColor: "#1976D2", flex: 1 }]}
              >
                <Text style={styles.bigButtonText}>Restore</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function RespondedAlertsScreen({ navigation }) {
  const { incidents } = useIncidentStore();
  const respondedIncidents = incidents.filter(i => i.status === 'responded');

  const renderRespondedAlert = ({ item }) => (
    <View style={styles.respondedCard}>
      <View style={styles.respondedDetails}>
        <Text style={styles.respondedText}>Incident ID: {item.id.slice(-6)}</Text>
        <Text style={styles.respondedText}>Responded on: {new Date(item.when).toLocaleString()}</Text>
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, padding: 16 }}>
       {/* 🔙 Back Button at Upper Left */}
      <TouchableOpacity
        onPress={() => navigation.goBack()}
        style={{
          flexDirection: "row",
          alignItems: "center",
          marginBottom: 10,
        }}
      >
        <Ionicons name="arrow-back" size={24} color="#007BFF" />
        <Text style={{ color: "#007BFF", fontSize: 16, marginLeft: 4 }}>
          Back
        </Text>
      </TouchableOpacity>

      <Text style={{ fontSize: 24, fontWeight: 'bold', marginBottom: 16 }}>RESPONDED ALERTS</Text>
      {respondedIncidents.length === 0 ? (
        <View style={styles.center}>
          <Text style={{ fontSize: 16, color: '#666' }}>No incidents have been responded to yet.</Text>
        </View>
      ) : (
        <FlatList
          data={respondedIncidents}
          renderItem={renderRespondedAlert}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: 100 }}
        />
      )}
     
    </View>
  );
}

function AdminHome({ navigation }) {
  const { incidents } = useIncidentStore();
  const { isAdmin, logout } = useContext(AdminContext);
  const { showToast } = useToast();
  const [confirmLogoutModal, setConfirmLogoutModal] = useState(false);

  useEffect(() => {
    if (!isAdmin) {
      navigation.reset({ index: 0, routes: [{ name: 'AdminLogin' }] });
    }
  }, [isAdmin]);

  const total = incidents.length;
  const byDay = {};
  for (let i = 0; i < 7; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    byDay[key] = 0;
  }
  incidents.forEach((inc) => {
    const day = new Date(inc.when).toISOString().slice(0, 10);
    if (day in byDay) byDay[day] += 1;
  });
  const dayKeys = Object.keys(byDay).reverse();

  const handleLogout = async () => {
    await logout();
    showToast('info', 'Admin logged out');
    setConfirmLogoutModal(false);
    navigation.reset({ index: 0, routes: [{ name: 'Welcome' }] });
  };

  return (
    <ScrollView style={{ flex: 1, padding: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Flame />
          <Text style={{ fontSize: 22, fontWeight: '800', marginLeft: 8 }}>FIRE SENSE - ADMIN</Text>
        </View>
        <TouchableOpacity onPress={() => navigation.navigate('Welcome')}>
          <Text style={{ color: '#666' }}></Text>
        </TouchableOpacity>
      </View>

      <View style={{ height: 16 }} />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <TouchableOpacity style={styles.adminTile} onPress={() => navigation.navigate('Alerts')}>
          <Text style={styles.tileTitle}>ALERTS</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.adminTile} onPress={() => navigation.navigate('RespondedAlerts')}>
          <Text style={styles.tileTitle}>RESPONDED</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.adminTile} onPress={() => navigation.navigate('AlertHistory')}>
          <Text style={styles.tileTitle}>HISTORY</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.adminTile} onPress={() => navigation.navigate('Users')}>
          <Text style={styles.tileTitle}>USERS</Text>
        </TouchableOpacity>
      </View>

      <View style={{ height: 18 }} />
      <Text style={{ fontWeight: '900', marginBottom: 8 }}>OVERALL</Text>

      <View style={{ height: 140, padding: 10, borderWidth: 1, borderColor: '#eee', borderRadius: 8 }}>
        <Text style={{ fontWeight: '700' }}>Number of Incidents (last 7 days)</Text>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', paddingTop: 8 }}>
          {dayKeys.map((d) => {
            const val = byDay[d];
            const max = Math.max(...Object.values(byDay), 1);
            const height = (val / max) * 80 + 8;
            return (
              <View key={d} style={{ flex: 1, alignItems: 'center' }}>
                <View style={{ width: 18, height, backgroundColor: '#E75B4D', borderRadius: 4 }} />
                <Text style={{ fontSize: 10, marginTop: 4 }}>{d.slice(5)}</Text>
              </View>
            );
          })}
        </View>
      </View>

      <View style={{ height: 18 }} />
      <Text style={{ fontSize: 18, fontWeight: '900' }}>Quick Stats</Text>
      <View style={{ marginTop: 8 }}>
        <Text>Total incidents: {total}</Text>
        <Text>Pending: {incidents.filter((i) => i.status === 'pending').length}</Text>
        <Text>Verified: {incidents.filter((i) => i.status === 'verified').length}</Text>
        <Text>Responded: {incidents.filter((i) => i.status === 'responded').length}</Text>
        <Text>Rejected: {incidents.filter((i) => i.status === 'rejected').length}</Text>
      </View>

      <View style={{ height: 18 }} />
      <BigButton title="LOGOUT ADMIN" onPress={() => setConfirmLogoutModal(true)} />

      <Modal visible={confirmLogoutModal} animationType="fade" transparent onRequestClose={() => setConfirmLogoutModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>CONFIRM LOGOUT</Text>
            <Text style={{ textAlign: 'center', marginBottom: 20, color: '#666' }}>
              Are you sure you want to log out?
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity 
                onPress={() => setConfirmLogoutModal(false)}
                style={[styles.bigButton, { backgroundColor: '#666', flex: 1 }]}
              >
                <Text style={styles.bigButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                onPress={handleLogout}
                style={[styles.bigButton, { flex: 1 }]}
              >
                <Text style={styles.bigButtonText}>Logout</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AdminProvider>
        <NavigationContainer theme={AppTheme}>
          <Stack.Navigator initialRouteName="Welcome" screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Welcome" component={WelcomeScreen} />
            <Stack.Screen name="Register" component={RegisterScreen} />
            <Stack.Screen name="Login" component={LoginScreen} />
            <Stack.Screen name="Home" component={HomeScreen} />
            <Stack.Screen name="IncidentLogs" component={IncidentLogsScreen} />
            <Stack.Screen name="AdminLogin" component={AdminLogin} />
            <Stack.Screen name="AdminHome" component={AdminHome} />
            <Stack.Screen name="Users" component={UsersScreen} />
            <Stack.Screen name="Alerts" component={AlertsScreen} />
            <Stack.Screen name="AlertHistory" component={AlertHistoryScreen} />
            <Stack.Screen name="RespondedAlerts" component={RespondedAlertsScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      </AdminProvider>
    </ToastProvider>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
     scrollContent: {
    padding: 16,
    alignItems: "center",
  },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    marginBottom: 16,
  },
  box: {
    minHeight: 100,
    marginBottom: 12,
    backgroundColor: "#f4511e",
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  boxText: {
    color: "#fff",
    fontSize: 18,
  },
  },
  appTitle: {
    fontSize: 32,
    fontWeight: '900',
    color: brand.red,
    marginTop: 10,
    letterSpacing: 1.5,
  },
  subtitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#888',
    marginTop: 8,
    marginBottom: 20,
  },
  bigButton: {
    backgroundColor: brand.red,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 8,
    width: '90%',
    alignSelf: 'center',
  },
  bigButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 12,
    textAlign: 'center',
  },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    padding: 12,
    borderRadius: 8,
    width: '100%',
    backgroundColor: '#fff',
  },
  pinInput: {
    borderWidth: 1,
    borderColor: '#ccc',
    padding: 12,
    borderRadius: 8,
    width: '60%',
    textAlign: 'center',
    fontSize: 24,
    letterSpacing: 4,
    marginBottom: 20,
  },
  linkBtn: {
    padding: 10,
  },
  link: {
    color: '#007BFF',
    fontWeight: 'bold',
  },
  toast: {
    position: 'absolute',
    bottom: 40,
    left: 20,
    right: 20,
    padding: 16,
    borderRadius: 8,
    zIndex: 100,
  },
  toastText: {
    color: 'white',
    fontWeight: 'bold',
    textAlign: 'center',
  },
  topbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#ccc',
  },
  centerSection: {
    flexGrow: 1,
    alignItems: 'center',
    paddingTop: 20,
    paddingBottom: 200,
  },
  circle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: brand.red,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 5,
    elevation: 6,
  },
  sectionTitle: {
    fontWeight: '800',
    marginBottom: 6,
  },
  uploadBox: {
    width: '100%',
    height: 100,
    borderWidth: 1,
    borderColor: '#ddd',
    borderStyle: 'dashed',
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    backgroundColor: '#fafafa',
  },
  mapBox: {
    width: '100%',
    height: 70,
    backgroundColor: '#f5f5f5',
    borderWidth: 1,
    borderColor: '#eee',
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  footerNav: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 80,
    borderTopWidth: 1,
    borderTopColor: '#eee',
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingBottom: Platform.OS === 'ios' ? 20 : 0,
  },
  footerButton: {
    alignItems: 'center',
  },
  footerText: {
    fontSize: 12,
    color: '#007BFF',
    marginTop: 4,
  },
  menuCover: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  menu: {
    width: '100%',
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 20,
    paddingBottom: Platform.OS === 'ios' ? 40 : 20,
    alignItems: 'center',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: '#f8f8f8',
    borderRadius: 8,
  },
  menuText: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  pill: {
    backgroundColor: brand.gray,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
  pillText: {
    fontWeight: 'bold',
    fontSize: 12,
    color: brand.text,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  logCard: {
    backgroundColor: '#f8f8f8',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#eee',
  },
  logTitle: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  logTimestamp: {
    fontSize: 12,
    color: '#666',
    marginTop: 4,
    marginBottom: 8,
  },
  logDetails: {
    fontSize: 14,
    color: brand.text,
  },
  logImage: {
    width: '100%',
    height: 150,
    borderRadius: 8,
    marginTop: 12,
  },
  logStatus: {
    alignSelf: 'flex-start',
    marginTop: 12,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
  },
  logStatusText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  adminTile: {
    backgroundColor: brand.gray,
    width: '48%',
    height: 100,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 8,
  },
  tileTitle: {
    fontWeight: '800',
    fontSize: 16,
    textAlign: 'center',
  },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: brand.gray,
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
  },
  userCardTitle: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  userCardSubtitle: {
    fontSize: 13,
    color: '#666',
  },
  alertCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    marginBottom: 16,
    overflow: 'hidden',
  },
  alertImage: {
    width: '100%',
    height: 180,
    resizeMode: 'cover',
    marginBottom: 12,
  },
  alertDetails: {
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  alertStatus: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  alertText: {
    fontSize: 14,
    color: '#555',
  },
  alertTimestamp: {
    fontSize: 12,
    color: '#999',
    marginTop: 8,
  },
  alertActions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
    paddingVertical: 12,
  },
  actionButton: {
    flex: 1,
    marginHorizontal: 4,
    padding: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  actionButtonText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  respondedCard: {
    backgroundColor: '#e6f7ff',
    padding: 16,
    borderRadius: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#007BFF',
    marginBottom: 12,
  },
  respondedDetails: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  respondedText: {
    fontSize: 14,
    color: '#333',
  },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    backgroundColor: '#f8f8f8',
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
  },
  statItem: {
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 20,
    fontWeight: 'bold',
    color: brand.text,
  },
  statLabel: {
    fontSize: 11,
    color: '#666',
    marginTop: 4,
  },
  historyCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderLeftWidth: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  historyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  historyId: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#666',
  },
  historyStatusBadge: {
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  historyStatusText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: 'bold',
  },
  historyImage: {
    width: '50%',
    height: 70,
    borderRadius: 8,
    marginVertical: 12,
  },
  historyNote: {
    fontSize: 14,
    color: brand.text,
    marginBottom: 8,
  },
  historyTimestamp: {
    fontSize: 12,
    color: '#999',
    marginBottom: 4,
  },
  historyMetadata: {
    fontSize: 11,
    color: '#666',
    marginTop: 2,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  modalContent: {
    width: '90%',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 24,
    alignItems: 'stretch',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 16,
    textAlign: 'center',
  },
  modalInput: {
    marginBottom: 12,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 16,
  },
  backBtn: {
    position: 'absolute',
    top: 60,
    left: 20,
    zIndex: 10,
    backgroundColor: '#fff',
    padding: 8,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 4,
  },
  
}); 