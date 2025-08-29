// App.js
import React, { useEffect, useState, useRef, createContext, useContext } from 'react';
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
  DEVICE_ID: 'firesense_device_id',
  PUSH_TOKEN: 'firesense_push_token',
};

// ✅ screen width & height constants
const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

/* -------------------- Toast (IG/FB-style bottom snackbar) -------------------- */
const ToastContext = createContext({ showToast: (_t, _m) => {} });
const useToast = () => useContext(ToastContext);

function ToastProvider({ children }) {
  const [toast, setToast] = useState(null); // {type:'success'|'error'|'warning'|'info', message:string}
  const animY = useRef(new Animated.Value(120)).current;
  const timerRef = useRef(null);

  const showToast = (type, message, duration = 3000) => {
    // clear existing timer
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

/* -------------------- Small components -------------------- */

// Small flame icon helper (falls back if assets not present)
const Flame = () => {
  try {
    return <Image source={require('./assets/icon.png')} style={{ width: 40, height: 40 }} />;
  } catch (e) {
    return <View style={{ width: 40, height: 40 }} />;
  }
};

const BigButton = ({ title, onPress, disabled }) => (
  <TouchableOpacity
    onPress={disabled ? undefined : onPress}
    style={[styles.bigButton, disabled && { opacity: 0.5 }]}
    activeOpacity={disabled ? 1 : 0.7}
  >
    <Text style={styles.bigButtonText}>{title}</Text>
  </TouchableOpacity>
);

const Input = (props) => (
  <TextInput {...props} placeholderTextColor={'#777'} style={[styles.input, props.style]} />
);

const Pill = ({ title, onPress }) => (
  <TouchableOpacity onPress={onPress} style={styles.pill}>
    <Text style={styles.pillText}>{title}</Text>
  </TouchableOpacity>
);

const Circle = ({ children }) => <View style={styles.circle}>{children}</View>;

/* ---------------- Incident store hook (AsyncStorage-backed) ---------------- */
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

  const addIncident = async (inc) => {
    const next = [inc, ...(incidents || [])];
    setIncidents(next);
    await AsyncStorage.setItem(KEYS.INCIDENTS, JSON.stringify(next));
  };

  return { incidents, addIncident };
}

/* ---------------- Utility: anti-abuse (rate limiting + scoring) ---------------- */
async function canSendAlert(minIntervalMs = 30_000) {
  try {
    const lastRaw = await AsyncStorage.getItem(KEYS.LAST_ALERT_TS);
    const last = Number(lastRaw || '0');
    const now = Date.now();
    const allowed = now - last >= minIntervalMs;
    return { allowed, remainingMs: Math.max(0, minIntervalMs - (now - last)) };
  } catch (e) {
    return { allowed: true, remainingMs: 0 };
  }
}
async function markAlertSent() {
  await AsyncStorage.setItem(KEYS.LAST_ALERT_TS, String(Date.now()));
  // decrement user score slightly to punish spamming
  const sRaw = await AsyncStorage.getItem(KEYS.USER_SCORE);
  const s = Number(sRaw || '100');
  await AsyncStorage.setItem(KEYS.USER_SCORE, String(Math.max(0, s - 1)));
}
async function getUserScore() {
  return Number((await AsyncStorage.getItem(KEYS.USER_SCORE)) || '100');
}

/* ---------------- Custom Back Button (hidden on Welcome & Home) ---------------- */
function CustomBackButton({ navigation }) {
  return (
    <TouchableOpacity
      style={styles.backBtn}
      onPress={() => navigation.goBack()}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
    >
      <Ionicons name="arrow-back" size={22} color="#007BFF" />
    </TouchableOpacity>
  );
}

/* ---------------- Screens ---------------- */
function WelcomeScreen({ navigation }) {
  const [hasPin, setHasPin] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    (async () => {
      const p = await AsyncStorage.getItem(KEYS.PIN);
      setHasPin(!!p);
    })();
  }, []);

  return (
    <View style={styles.center}>
      <Flame />
      <Text style={styles.appTitle}>FIRE SENSE</Text>

      <View style={{ height: 24 }} />
      <View style={{ flexDirection: 'row', gap: 16 }}>
        <Pill
          title={hasPin ? 'USE PIN' : 'REGISTER FIRST'}
          onPress={() => (hasPin ? navigation.navigate('PinEntry') : navigation.navigate('Register'))}
        />
      </View>

      <View style={{ height: 20 }} />
      <TouchableOpacity onPress={() => navigation.navigate('Register')} style={styles.linkBtn}>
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

  const [pin, setPin] = useState('');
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
    // PIN check
    if (!pin) return showToast('warning', 'Please enter a PIN');
    if (pin.length !== 4) return showToast('error', 'PIN must be exactly 4 digits');

    // Email check
    if (!email) return showToast('warning', 'Please enter your email');
    if (!email.includes('@')) return showToast('error', 'Please enter a valid email');
    if (!email2) return showToast('warning', 'Please confirm your email');
    if (email !== email2) return showToast('error', 'Emails do not match');

    // Contact number check
    if (!contact) return showToast('warning', 'Please enter your contact number');
    if (contact.length < 7) return showToast('error', 'Please enter a valid contact number');

    // Date of birth check
    if (!dob) return showToast('warning', 'Enter date of birth in YYYY-MM-DD');
    const dobDate = new Date(dob);
    if (isNaN(dobDate.getTime()))
      return showToast('error', 'Date of birth format must be YYYY-MM-DD');

    const age = Math.floor((Date.now() - dobDate.getTime()) / 31557600000);
    if (age < 18) return showToast('error', 'You must be 18 or older to register');

    // ID Upload check
    if (!idUri) return showToast('warning', 'Please upload a valid government ID');

    // Terms check
    if (!termsAccepted) return showToast('error', 'You must accept the Terms & Policy');

    // Save profile (✅ use KEYS consistently)
    const profile = { pin, email, contact, dob, idUri, device: Device.osName || 'unknown' };
    await AsyncStorage.setItem(KEYS.PIN, pin);
    await AsyncStorage.setItem(KEYS.PROFILE, JSON.stringify(profile));
    await AsyncStorage.setItem(KEYS.USER_SCORE, '100');

    showToast('success', 'Registration complete');
    navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
  };

  const isFormValid = pin && email && email2 && contact && dob && termsAccepted;

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 100 }}>
      <Text style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 20 }}>REGISTRATION FORM</Text>

      <Text>PIN NUMBER</Text>
      <Input
        keyboardType="number-pad"
        maxLength={4}
        value={pin}
        onChangeText={setPin}
        style={{ marginBottom: 10 }}
      />

      <Text>EMAIL ADDRESS</Text>
      <Input
        autoCapitalize="none"
        value={email}
        onChangeText={setEmail}
        style={{ marginBottom: 10 }}
      />

      <Text>CONFIRM EMAIL ADDRESS</Text>
      <Input
        autoCapitalize="none"
        value={email2}
        onChangeText={setEmail2}
        style={{ marginBottom: 10 }}
      />

      <Text>CONTACT NUMBER</Text>
      <Input
        keyboardType="phone-pad"
        value={contact}
        onChangeText={setContact}
        style={{ marginBottom: 10 }}
      />

      <Text>DATE OF BIRTH (YYYY-MM-DD)</Text>
      <Input value={dob} onChangeText={setDob} placeholder="2000-01-01" style={{ marginBottom: 20 }} />

      <TouchableOpacity
        onPress={pickId}
        style={{
          marginBottom: 20,
          padding: 14,
          backgroundColor: '#f2f2f2',
          borderRadius: 10,
          alignItems: 'center',
        }}
      >
        <Text style={{ fontWeight: '600' }}>UPLOAD GOV ID (IMAGE)</Text>
      </TouchableOpacity>
      {idUri ? (
        <Image
          source={{ uri: idUri }}
          style={{ height: 55,marginBottom: 20, borderRadius: 5, width: '50%' }}
        />
      ) : null}

      {/* Agree Switch */}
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

      {/* Terms Modal */}
      <Modal
        visible={showTerms}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowTerms(false)}
      >
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' }}>
          <View
            style={{
              height: '50%',
              backgroundColor: 'white',
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
              padding: 20,
            }}
          >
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
              style={{
                marginTop: 16,
                backgroundColor: '#007bff',
                padding: 12,
                borderRadius: 8,
                alignItems: 'center',
              }}
            >
              <Text style={{ color: 'white', fontWeight: 'bold' }}>OK</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* REGISTER BUTTON */}
      <BigButton
        title={'REGISTER'}
        onPress={doRegister}
        disabled={!isFormValid}
      />
    </ScrollView>
  );
}

function PinEntryScreen({ navigation }) {
  const [pin, setPin] = useState('');
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    (async () => {
      const possible = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      setBiometricAvailable(possible && enrolled);
    })();
  }, []);

  const biometricLogin = async () => {
    try {
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Login with Biometrics',
      });
      if (res.success) {
        navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
      } else {
        showToast('error', 'Biometric authentication failed');
      }
    } catch (e) {
      showToast('error', `Biometrics failed: ${e?.message || String(e)}`);
    }
  };

  const handleLogin = async () => {
    const saved = await AsyncStorage.getItem(KEYS.PIN);
    if (!saved) {
      showToast('warning', 'Please register first');
      navigation.replace('Register');
      return;
    }
    if (pin.length !== 4) {
      showToast('warning', 'Enter your 4-digit PIN');
      return;
    }
    if (saved === pin) {
      navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
    } else {
      showToast('error', 'Wrong PIN, please try again');
      setPin('');
    }
  };

  return (
    <View style={[styles.center, { paddingBottom: 90 }]}>
      <Flame />
      <Text style={styles.appTitle}>FIRE SENSE</Text>
      <Text style={styles.subtitle}>ENTER YOUR PIN</Text>

      <TextInput
        style={styles.pinInput}
        placeholder="••••"
        value={pin}
        onChangeText={setPin}
        keyboardType="numeric"
        secureTextEntry
        maxLength={4}
      />

      <BigButton title={'LOG IN'} onPress={handleLogin} />

      {biometricAvailable && (
        <TouchableOpacity onPress={biometricLogin} style={{ marginTop: 10 }}>
          <Text style={{ color: '#007BFF' }}>Use Biometrics</Text>
        </TouchableOpacity>
      )}

      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          width: '90%',
          marginTop: 8,
        }}
      >
        <TouchableOpacity onPress={() => showToast('info', 'Contact support to reset your PIN.')}>
          <Text style={styles.linkTiny}>FORGOT PIN?</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => showToast('info', 'support@firesense.app')}>
          <Text style={styles.linkTiny}>CONTACT US</Text>
        </TouchableOpacity>
      </View>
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
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      quality: 0.7,
    });
    if (!res.canceled) {
      setAttachment(res.assets[0].uri);
      showToast('success', 'Evidence uploaded successfully');
    }
  };

const verifyLocation = async () => {
  setVerified(true);
  showToast("info", "Verification complete (no location required)");
};


  // placeholder: upload media to the cloud -> in prod, replace with actual Storage uploads
  async function uploadMediaPlaceholder(uri) {
    if (!uri) return null;
    return uri; // for demo, we just store the local uri
  }
const sendAlert = async () => {
  if (sending) return;

  const gate = await canSendAlert(60_000); // 1-minute cooldown
  if (!gate.allowed) {
    return showToast('warning', `Please wait ${Math.ceil(gate.remainingMs / 1000)}s`);
  }

  if (!verified) {
    return showToast('warning', 'Please verify first');
  }

  setSending(true);
  try {
    const mediaUrl = await uploadMediaPlaceholder(attachment);
    const incident = {
      id: Date.now().toString(),
      type: 'FIRE INCIDENT',
      coords: null, // 🔥 removed location
      when: new Date().toISOString(),
      note,
      media: mediaUrl,
      device: Device.osName || 'unknown',
    };

    await store.addIncident(incident);
    await markAlertSent();

    if (pushToken) {
      Notifications.scheduleNotificationAsync({
        content: {
          title: 'Alert Sent',
          body: 'Your incident has been logged and responders notified (simulated).',
        },
        trigger: null,
      });
    }

    showToast('success', 'CACAG notified automatically. Incident logged.');
    setAttachment(null);
    setNote('');
  } catch (e) {
    console.warn(e);
    showToast('error', `Failed to send alert: ${e?.message || String(e)}`);
  } finally {
    setSending(false);
  }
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

      <View style={styles.centerSection}>
        <Circle>
          <TouchableOpacity onPress={sendAlert} style={{ alignItems: 'center' }}>
            <Text style={{ color: 'white', fontWeight: '800', fontSize: 14, textAlign: 'center' }}>
              SEND ALERT
            </Text>
          </TouchableOpacity>
        </Circle>
        <Text
          style={{
            fontSize: 12,
            marginTop: 8,
            textAlign: 'center',
            paddingHorizontal: 20,
            color: '#666',
          }}
        >
          TAP TO AUTOMATICALLY NOTIFY CACAG
        </Text>

        <View style={{ alignSelf: 'stretch', paddingHorizontal: 24, marginTop: 18 }}>
          <Text style={styles.sectionTitle}>UPLOAD EVIDENCE</Text>
          <View style={{ alignItems: 'flex-start', marginBottom: 12 }}>
            <Pill title={'UPLOAD ATTACHMENT'} onPress={pickImage} />
          </View>
          <View style={[styles.uploadBox, attachment && { justifyContent: 'flex-start', padding: 12 }]}>
            {attachment ? (
              <Image
                source={{ uri: attachment }}
                style={{ width: '100%', height: '150%', borderRadius: 6 }}
                resizeMode="cover"
              />
            ) : (
              <Text style={{ fontSize: 36, color: '#999' }}>＋</Text>
            )}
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
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Short description"
            style={{ borderWidth: 1, padding: 8, borderRadius: 6 }}
          />
        </View>

        <View style={{ width: '90%', marginTop: 16 }}>
          <BigButton title={'INCIDENT LOGS'} onPress={() => navigation.navigate('IncidentLogs')} />
          <View style={{ height: 8 }} />
        </View>
      </View>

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
              <Text style={styles.menuText}>SILENT MODE</Text>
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
                navigation.reset({ index: 0, routes: [{ name: 'Welcome' }] });
              }}
            />
            <View style={{ height: 14 }} />
            <BigButton title="Close" onPress={() => setMenu(false)} />
          </View>
        </View>
      </Modal>

      <StatusBar style="dark" />
      {/* Footer on Home screen only */}
      <View style={styles.footerNav}>
        <TouchableOpacity onPress={() => navigation.navigate('Home')} style={styles.footerButton}>
          <Ionicons name="home" size={24} color="#007BFF" />
          <Text style={styles.footerText}>Home</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function IncidentLogsScreen() {
  const { incidents } = useIncidentStore();
  return (
    <View style={{ flex: 1, padding: 16, paddingBottom: 90 }}>
      <Text style={{ fontSize: 22, fontWeight: '800', marginBottom: 8 }}>INCIDENT LOGS</Text>
      <ScrollView contentContainerStyle={{ paddingBottom: 16 }}>
        {incidents.length === 0 && <Text>No incidents yet.</Text>}
        {incidents.map((inc) => (
          <View key={inc.id} style={styles.logCard}>
            <View
              style={{
                height: 80,
                backgroundColor: '#eee',
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text>🗺️</Text>
            </View>
            <View style={{ padding: 10 }}>
              <Text style={{ fontWeight: '800' }}>REPORT INFO</Text>
              <View style={{ height: 6 }} />
              <View style={{ backgroundColor: brand.red, borderRadius: 8, padding: 10 }}>
                <Text style={{ color: '#fff', fontWeight: '800' }}>FIRE INCIDENT</Text>
                <Text style={{ color: '#fff' }}>{new Date(inc.when).toLocaleString()}</Text>
                {inc.note ? <Text style={{ color: '#fff' }}>{inc.note}</Text> : null}
              </View>
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

/* ----------------- Navigator ----------------- */
function RootNavigator() {
  return (
    <NavigationContainer theme={AppTheme}>
      <Stack.Navigator
        initialRouteName="Welcome"
        screenOptions={({ navigation, route }) => ({
          headerShown: true,
          headerLeft: () =>
            route.name === 'Welcome' || route.name === 'Home' ? null : (
              <CustomBackButton navigation={navigation} />
            ),
          headerTitle: '',
        })}
      >
        <Stack.Screen name="Welcome" component={WelcomeScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Register" component={RegisterScreen} />
        <Stack.Screen name="PinEntry" component={PinEntryScreen} />
        <Stack.Screen name="IncidentLogs" component={IncidentLogsScreen} />
        <Stack.Screen name="Home" component={HomeScreen} options={{ headerShown: false }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <RootNavigator />
    </ToastProvider>
  );
}

/* ----------------- Styles ----------------- */
const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SCREEN_WIDTH * 0.04, gap: 4 },
  centerSection: { flex: 1, alignItems: 'center' },

  appTitle: { fontWeight: '900', fontSize: SCREEN_WIDTH * 0.05, marginTop: 2 },
  subtitle: { marginTop: 2, fontSize: SCREEN_WIDTH * 0.032, fontWeight: '600' },

  link: { marginTop: 4, fontWeight: '700' },
  linkBtn: { padding: 4, borderRadius: 5, backgroundColor: '#e9e9e9' },
  linkTiny: { fontSize: SCREEN_WIDTH * 0.024, color: '#555' },

  form: { alignItems: 'center', gap: 4, padding: SCREEN_WIDTH * 0.04 },
  formTitle: { fontSize: SCREEN_WIDTH * 0.038, fontWeight: '900', marginVertical: 6 },
  label: { alignSelf: 'flex-start', fontSize: SCREEN_WIDTH * 0.026, marginTop: 4, fontWeight: '700' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 5, padding: SCREEN_WIDTH * 0.024, width: '100%' },

  pinInput: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 5,
    padding: SCREEN_WIDTH * 0.025,
    fontSize: SCREEN_WIDTH * 0.042,
    textAlign: 'center',
    marginBottom: 12,
    width: SCREEN_WIDTH * 0.3,
    letterSpacing: 4,
  },

  bigButton: {
    backgroundColor: brand.red,
    paddingVertical: SCREEN_HEIGHT * 0.009,
    paddingHorizontal: SCREEN_WIDTH * 0.03,
    borderRadius: 5,
    alignItems: 'center',
    marginTop: 6,
  },
  bigButtonText: { color: '#fff', fontWeight: '800', fontSize: SCREEN_WIDTH * 0.03 },

  pill: {
    backgroundColor: '#E75B4D',
    paddingHorizontal: SCREEN_WIDTH * 0.024,
    paddingVertical: SCREEN_HEIGHT * 0.008,
    borderRadius: 5,
  },
  pillText: { color: '#fff', fontWeight: '800', fontSize: SCREEN_WIDTH * 0.026 },

  circle: {
    width: SCREEN_WIDTH * 0.18,
    height: SCREEN_WIDTH * 0.18,
    borderRadius: (SCREEN_WIDTH * 0.18) / 2,
    backgroundColor: '#E75B4D',
    alignItems: 'center',
    justifyContent: 'center',
  },

  topbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SCREEN_WIDTH * 0.02,
    paddingVertical: SCREEN_HEIGHT * 0.009,
  },
  backBtn: {
    marginLeft: SCREEN_WIDTH * 0.01,
    backgroundColor: '#E9F0FF',
    padding: SCREEN_WIDTH * 0.012,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 1,
    elevation: 2,
  },

  sectionTitle: { fontWeight: '900', marginBottom: 3, fontSize: SCREEN_WIDTH * 0.03 },

  uploadBox: {
    height: SCREEN_HEIGHT * 0.1,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SCREEN_WIDTH * 0.015,
  },
  mapBox: {
    height: SCREEN_HEIGHT * 0.1,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 5,
  },

  menuCover: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-start' },
  menu: { backgroundColor: '#fff', padding: SCREEN_WIDTH * 0.02, paddingTop: SCREEN_HEIGHT * 0.04, width: '65%', height: '100%' },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  menuText: { fontWeight: '600', fontSize: SCREEN_WIDTH * 0.026 },

  logCard: {
    backgroundColor: '#fff',
    borderRadius: 8,
    overflow: 'hidden',
    marginBottom: 10,
    borderColor: '#eee',
    borderWidth: 1,
  },

  footerNav: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingVertical: SCREEN_HEIGHT * 0.009,
    borderTopWidth: 1,
    borderTopColor: '#ddd',
    backgroundColor: '#F9F9F9',
  },
  footerButton: { alignItems: 'center' },
  footerText: { fontSize: SCREEN_WIDTH * 0.024, marginTop: 1, color: '#007BFF' },

  // Toast
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 24,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  toastText: { color: '#fff', fontSize: 14, fontWeight: '700', textAlign: 'center' },
});
