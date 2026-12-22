import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, AppState, KeyboardAvoidingView, Platform,
  Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import { discoverHousehold, joinLanHost, pushLanData, startLanHost, stopLanHost, updateLanHostData } from './src/lanSync';

type Profile = { id: string; name: string };
type GroceryItem = {
  id: string; name: string; store: string; quantity: string; note: string;
  addedBy: string; purchased: boolean; purchasedAt: number | null; createdAt: number;
};
type AppData = { profiles: Profile[]; activeProfileId: string | null; items: GroceryItem[] };
const STORAGE_KEY = 'smart-grocery-data-v1';
const STORE_SUGGESTIONS = ['Walmart', 'Costco', 'Amazon', 'No Frills', 'Loblaws', 'Metro', 'Other'];
const QUICK_ITEMS = ['🥛 Milk', '🥚 Eggs', '🍞 Bread', '🍌 Bananas', '🧀 Cheese', '🍎 Apples', '🥑 Avocado', '🍗 Chicken'];
const EMPTY: AppData = { profiles: [], activeProfileId: null, items: [] };
const palette = {
  ink: '#17231D', muted: '#718078', green: '#216B4B', greenLight: '#E7F2EB',
  paper: '#F5F7F4', white: '#FFFFFF', line: '#E5EAE6', orange: '#B86A2B',
  red: '#B54747'
};
const makeId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const startOfToday = (date = new Date()) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

export default function App() {
  const [data, setData] = useState<AppData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [profileName, setProfileName] = useState('');
  const [itemName, setItemName] = useState('');
  const [store, setStore] = useState('Walmart');
  const [quantity, setQuantity] = useState('');
  const [note, setNote] = useState('');
  const [showProfileTools, setShowProfileTools] = useState(false);
  const [sharing, setSharing] = useState<{ role: 'host' | 'guest'; host: string; pin: string } | null>(null);
  const [pairAddress, setPairAddress] = useState('');
  const [pairPin, setPairPin] = useState('');
  const [sharingBusy, setSharingBusy] = useState(false);
  const [sharingMessage, setSharingMessage] = useState('Finding your household…');
  const autoConnectStarted = useRef(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        const saved: AppData = raw ? JSON.parse(raw) : EMPTY;
        const cleaned = cleanupPurchased(saved);
        if (alive) setData(cleaned);
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
      } catch {
        Alert.alert('Storage issue', 'The saved list could not be read. Your existing data may need attention.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (loading) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() =>
      Alert.alert('Save issue', 'Your latest changes could not be saved on this device.')
    );
  }, [data, loading]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') setData(current => cleanupPurchased(current));
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (loading || !activeProfile || autoConnectStarted.current || sharing) return;
    autoConnectStarted.current = true;
    let alive = true;
    (async () => {
      try {
        await new Promise(resolve => setTimeout(resolve, 450 + Math.random() * 900));
        const found = await discoverHousehold(3500);
        if (!alive) return;
        if (found) {
          const remote = await joinLanHost(found.host, found.pin);
          if (!alive) return;
          setData(remote);
          setSharing({ role: 'guest', host: found.host, pin: found.pin });
          setSharingMessage('Connected automatically · live household list');
        } else {
          const pin = Math.floor(100000 + Math.random() * 900000).toString();
          const ip = await startLanHost(pin, data, remote => setData(remote));
          if (!alive) { stopLanHost(); return; }
          setSharing({ role: 'host', host: ip, pin });
          setSharingMessage('Household ready · waiting for another phone');
        }
      } catch (error: any) {
        if (alive) setSharingMessage(error?.message || 'Could not start Wi-Fi sharing. Your list is still saved on this phone.');
      }
    })();
    return () => { alive = false; };
  }, [loading, data.activeProfileId]);

  useEffect(() => {
    if (!sharing) return;
    let alive = true;
    if (sharing.role === 'host') updateLanHostData(data);
    else pushLanData(sharing.host, sharing.pin, data).catch(() => {
      if (alive) setSharingMessage('Connection interrupted — trying to reconnect');
    });
    const poll = sharing.role === 'guest' ? setInterval(async () => {
      try {
        const remote = await joinLanHost(sharing.host, sharing.pin);
        if (alive) {
          setData(current => JSON.stringify(current) === JSON.stringify(remote) ? current : remote);
          setSharingMessage('Connected · changes sync automatically');
        }
      } catch {
        if (alive) setSharingMessage('Reconnecting… keep both phones on the same Wi-Fi');
      }
    }, 2000) : null;
    return () => { alive = false; if (poll) clearInterval(poll); };
  }, [sharing, data]);

  useEffect(() => () => stopLanHost(), []);

  const activeProfile = data.profiles.find(p => p.id === data.activeProfileId) ?? null;
  const grouped = useMemo(() => {
    const groups: Record<string, GroceryItem[]> = {};
    data.items.forEach(item => { (groups[item.store] ??= []).push(item); });
    Object.keys(groups).forEach(key => groups[key].sort((a, b) =>
      Number(a.purchased) - Number(b.purchased) || a.createdAt - b.createdAt
    ));
    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
  }, [data.items]);
  const remaining = data.items.filter(item => !item.purchased).length;
  const purchased = data.items.filter(item => item.purchased).length;

  function cleanupPurchased(current: AppData): AppData {
    const cutoff = startOfToday();
    return { ...current, items: current.items.filter(item =>
      !item.purchased || !item.purchasedAt || item.purchasedAt >= cutoff
    ) };
  }

  async function createHousehold() {
    if (sharingBusy) return;
    setSharingBusy(true);
    const pin = Math.floor(100000 + Math.random() * 900000).toString();
    try {
      const ip = await startLanHost(pin, data, remote => setData(remote));
      setSharing({ role: 'host', host: ip, pin });
      setSharingMessage('Household is ready for another phone to join');
    } catch (error: any) {
      Alert.alert('Could not start sharing', error?.message || 'Check that Wi-Fi is enabled and try again.');
    } finally { setSharingBusy(false); }
  }

  async function joinHousehold() {
    if (sharingBusy) return;
    const host = pairAddress.trim();
    const pin = pairPin.trim();
    if (!host || !/^\d{6}$/.test(pin)) {
      Alert.alert('Enter connection details', 'Enter the host phone’s Wi-Fi IP address and its 6-digit PIN.');
      return;
    }
    setSharingBusy(true);
    try {
      const remote = await joinLanHost(host, pin);
      setData(remote);
      setSharing({ role: 'guest', host, pin });
      setSharingMessage('Connected · changes sync automatically');
      setPairAddress('');
      setPairPin('');
    } catch (error: any) {
      Alert.alert('Could not join household', error?.message || 'Check both phones are on the same Wi-Fi.');
    } finally { setSharingBusy(false); }
  }

  function leaveHousehold() {
    if (sharing?.role === 'host') stopLanHost();
    setSharing(null);
    setSharingMessage('Not sharing yet');
  }

  function addProfile() {
    const name = profileName.trim();
    if (!name) return Alert.alert('Enter a name', 'Add a name for this device profile.');
    const existing = data.profiles.find(p => p.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      setData(current => ({ ...current, activeProfileId: existing.id }));
    } else {
      const profile = { id: makeId(), name };
      setData(current => ({ ...current, profiles: [...current.profiles, profile], activeProfileId: profile.id }));
    }
    setProfileName('');
  }

  function addQuickItem(label: string) {
    const cleanName = label.replace(/^[^\p{L}\p{N}]+\s*/u, '').trim();
    if (!activeProfile || !cleanName) return;
    const item: GroceryItem = { id: makeId(), name: cleanName, store, quantity: '', note: '', addedBy: activeProfile.name, purchased: false, purchasedAt: null, createdAt: Date.now() };
    setData(current => ({ ...current, items: [...current.items, item] }));
  }

  function addItem() {
    if (!activeProfile) return;
    const cleanName = itemName.trim();
    const cleanStore = store.trim();
    if (!cleanName) return Alert.alert('Item name required', 'Enter the grocery item you want to add.');
    if (!cleanStore) return Alert.alert('Store required', 'Enter a store name.');
    const item: GroceryItem = {
      id: makeId(), name: cleanName, store: cleanStore, quantity: quantity.trim(),
      note: note.trim(), addedBy: activeProfile.name, purchased: false,
      purchasedAt: null, createdAt: Date.now()
    };
    setData(current => ({ ...current, items: [...current.items, item] }));
    setItemName(''); setQuantity(''); setNote('');
  }

  function togglePurchased(id: string) {
    setData(current => ({
      ...current,
      items: current.items.map(item => item.id === id
        ? { ...item, purchased: !item.purchased, purchasedAt: item.purchased ? null : Date.now() }
        : item)
    }));
  }

  function removeItem(id: string) {
    Alert.alert('Remove item?', 'This item will be deleted from this device.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () =>
        setData(current => ({ ...current, items: current.items.filter(item => item.id !== id) }))
      }
    ]);
  }

  if (loading) return <View style={styles.loading}><ActivityIndicator size="large" color={palette.green} /><Text style={styles.muted}>Loading your list…</Text></View>;

  if (!activeProfile) return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ExpoStatusBar style="dark" />
      <View style={styles.welcome}>
        <View style={styles.logo}><Text style={styles.logoText}>✓</Text></View>
        <Text style={styles.eyebrow}>SMART GROCERY</Text>
        <Text style={styles.welcomeTitle}>Your list,{"\n"}a little simpler.</Text>
        <Text style={styles.welcomeCopy}>Create a profile to start keeping your household shopping list on this device.</Text>
        <TextInput value={profileName} onChangeText={setProfileName} placeholder="Your name" placeholderTextColor="#98A39C" style={styles.input} returnKeyType="done" onSubmitEditing={addProfile} />
        <Pressable style={styles.primaryButton} onPress={addProfile}><Text style={styles.primaryButtonText}>Create profile</Text></Pressable>
        <Text style={styles.footnote}>Your list is stored locally on this phone.</Text>
      </View>
    </KeyboardAvoidingView>
  );

  return (
    <View style={styles.screen}>
      <ExpoStatusBar style="dark" />
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>SMART GROCERY</Text>
          <Text style={styles.headerTitle}>Shopping list</Text>
        </View>
        <Pressable style={styles.profilePill} onPress={() => setShowProfileTools(value => !value)}>
          <View style={styles.avatar}><Text style={styles.avatarText}>{activeProfile.name.slice(0, 1).toUpperCase()}</Text></View>
          <Text style={styles.profileName}>{activeProfile.name}</Text>
          <Text style={styles.chevron}>⌄</Text>
        </Pressable>
      </View>

      {showProfileTools && <View style={styles.profilePanel}>
        <Text style={styles.panelTitle}>Switch profile</Text>
        {data.profiles.map(profile => <Pressable key={profile.id} style={styles.profileOption} onPress={() => { setData(current => ({ ...current, activeProfileId: profile.id })); setShowProfileTools(false); }}>
          <Text style={styles.bodyText}>{profile.name}{profile.id === activeProfile.id ? '  ✓' : ''}</Text>
        </Pressable>)}
        <View style={styles.inlineProfile}>
          <TextInput value={profileName} onChangeText={setProfileName} placeholder="Add another profile" placeholderTextColor="#98A39C" style={[styles.input, styles.profileInput]} />
          <Pressable style={styles.smallButton} onPress={addProfile}><Text style={styles.smallButtonText}>Add</Text></Pressable>
        </View>
        <Text style={styles.footnote}>Profiles are currently stored on this device only.</Text>
      </View>}

      <View style={styles.summary}>
        <View><Text style={styles.summaryNumber}>{remaining}</Text><Text style={styles.summaryLabel}>TO BUY</Text></View>
        <View style={styles.summaryDivider} />
        <View><Text style={styles.summaryNumber}>{purchased}</Text><Text style={styles.summaryLabel}>PURCHASED</Text></View>
        <View style={styles.summarySpacer} />
        <View style={styles.localBadge}><View style={styles.dot} /><Text style={styles.localBadgeText}>{sharing ? "Household live" : "Auto-connecting"}</Text></View>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.addCard}>
          <Text style={styles.sectionTitle}>Add an item</Text>
          <TextInput value={itemName} onChangeText={setItemName} placeholder="What do you need?" placeholderTextColor="#98A39C" style={styles.input} returnKeyType="done" onSubmitEditing={addItem} />
          <Text style={styles.quickLabel}>QUICK ADD</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {QUICK_ITEMS.map(option => <Pressable key={option} onPress={() => addQuickItem(option)} style={styles.quickChip}><Text style={styles.quickChipText}>{option}</Text></Pressable>)}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {STORE_SUGGESTIONS.map(option => <Pressable key={option} onPress={() => setStore(option)} style={[styles.chip, store === option && styles.chipSelected]}><Text style={[styles.chipText, store === option && styles.chipTextSelected]}>{option}</Text></Pressable>)}
          </ScrollView>
          <TextInput value={store} onChangeText={setStore} placeholder="Store name" placeholderTextColor="#98A39C" style={styles.input} />
          <View style={styles.twoFields}>
            <TextInput value={quantity} onChangeText={setQuantity} placeholder="Quantity (optional)" placeholderTextColor="#98A39C" style={[styles.input, styles.halfInput]} />
            <TextInput value={note} onChangeText={setNote} placeholder="Note (optional)" placeholderTextColor="#98A39C" style={[styles.input, styles.halfInput]} />
          </View>
          <Pressable style={styles.primaryButton} onPress={addItem}><Text style={styles.primaryButtonText}>＋  Add to list</Text></Pressable>
        </View>

        <View style={styles.listHeading}>
          <Text style={styles.sectionTitle}>Your groceries</Text>
          <Text style={styles.countText}>{data.items.length} {data.items.length === 1 ? 'item' : 'items'}</Text>
        </View>

        {grouped.length === 0 ? <View style={styles.emptyState}><Text style={styles.emptyIcon}>🛒</Text><Text style={styles.emptyTitle}>Your list is clear</Text><Text style={styles.muted}>Add your first grocery item above.</Text></View> :
          grouped.map(([storeName, items]) => <View key={storeName} style={styles.storeGroup}>
            <View style={styles.storeHeading}><Text style={styles.storeTitle}>{storeName}</Text><Text style={styles.storeCount}>{items.filter(i => !i.purchased).length} left</Text></View>
            {items.map(item => <View key={item.id} style={styles.itemRow}>
              <Pressable onPress={() => togglePurchased(item.id)} style={[styles.check, item.purchased && styles.checkDone]}><Text style={styles.checkMark}>{item.purchased ? '✓' : ''}</Text></Pressable>
              <View style={styles.itemMain}>
                <Text style={[styles.itemName, item.purchased && styles.itemPurchased]}>{item.name}</Text>
                {(item.quantity || item.note) ? <Text style={styles.itemMeta}>{[item.quantity, item.note].filter(Boolean).join(' · ')}</Text> : null}
                <Text style={styles.itemBy}>Added by {item.addedBy}</Text>
              </View>
              <Pressable onPress={() => removeItem(item.id)} hitSlop={10} style={styles.removeButton}><Text style={styles.removeText}>×</Text></Pressable>
            </View>)}
          </View>)
        }
        <View style={styles.syncCard}>
          <Text style={styles.syncTitle}>🏡 Your household</Text>
          <Text style={styles.syncCopy}>Smart Grocery automatically looks for another phone on your Wi-Fi. No address or PIN needed.</Text>
          {sharing ? <>
            <View style={styles.connectionBadge}><View style={styles.dot} /><Text style={styles.connectionText}>CONNECTED AUTOMATICALLY</Text></View>
            <Text style={styles.syncCopy}>This phone is {sharing.role === 'host' ? 'sharing' : 'connected to'} the household list. Changes sync while both phones are on the same Wi-Fi.</Text>
            <Text style={styles.connectionText}>{sharingMessage}</Text>
            <Pressable style={styles.secondaryButton} onPress={leaveHousehold}><Text style={styles.secondaryButtonText}>Disconnect this phone</Text></Pressable>
          </> : <>
            <Text style={styles.syncStatus}>{sharingMessage.toUpperCase()}</Text>
            <ActivityIndicator size="small" color={palette.green} style={{ marginTop: 10 }} />
            <Text style={styles.syncCopy}>Your list works offline too. If your router blocks device discovery, use a non-guest Wi-Fi network.</Text>
          </>}
          <Text style={styles.bottomNote}>Both phones must use the same trusted Wi-Fi. Keep the household app open. Sharing is local to your network and is not encrypted.</Text>
        </View>
        <Text style={styles.bottomNote}>Purchased items are cleared after midnight when the app is next opened or returns to the foreground. The phone's operating system may delay background cleanup.</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.paper, paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight ?? 0) : 0 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: palette.paper },
  welcome: { flex: 1, justifyContent: 'center', paddingHorizontal: 28 },
  logo: { width: 54, height: 54, borderRadius: 18, backgroundColor: palette.green, alignItems: 'center', justifyContent: 'center', marginBottom: 28 },
  logoText: { color: palette.white, fontSize: 30, fontWeight: '800' },
  eyebrow: { color: palette.green, fontSize: 11, letterSpacing: 2, fontWeight: '800', marginBottom: 8 },
  welcomeTitle: { color: palette.ink, fontSize: 42, lineHeight: 48, fontWeight: '800', letterSpacing: -1.5 },
  welcomeCopy: { color: palette.muted, fontSize: 15, lineHeight: 23, marginTop: 14, marginBottom: 28 },
  footnote: { color: palette.muted, fontSize: 11, lineHeight: 16, marginTop: 12 },
  header: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerTitle: { color: palette.ink, fontSize: 28, fontWeight: '800', letterSpacing: -0.7 },
  profilePill: { flexDirection: 'row', alignItems: 'center', backgroundColor: palette.white, borderRadius: 24, padding: 6, paddingRight: 12, gap: 7, borderWidth: 1, borderColor: palette.line },
  avatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: palette.greenLight, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: palette.green, fontWeight: '800' },
  profileName: { color: palette.ink, fontSize: 12, fontWeight: '700' },
  chevron: { color: palette.muted, fontSize: 17 },
  profilePanel: { marginHorizontal: 20, padding: 14, backgroundColor: palette.white, borderRadius: 16, borderWidth: 1, borderColor: palette.line, marginBottom: 8 },
  panelTitle: { color: palette.ink, fontWeight: '800', marginBottom: 8 },
  profileOption: { paddingVertical: 8 },
  bodyText: { color: palette.ink, fontSize: 14, fontWeight: '600' },
  inlineProfile: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 8 },
  profileInput: { flex: 1, marginBottom: 0 },
  smallButton: { paddingHorizontal: 16, paddingVertical: 12, backgroundColor: palette.green, borderRadius: 11 },
  smallButtonText: { color: palette.white, fontWeight: '700' },
  summary: { marginHorizontal: 20, backgroundColor: palette.greenLight, borderRadius: 16, padding: 15, flexDirection: 'row', alignItems: 'center', gap: 16 },
  summaryNumber: { fontSize: 22, fontWeight: '800', color: palette.ink },
  summaryLabel: { fontSize: 9, letterSpacing: 1.1, fontWeight: '800', color: palette.muted, marginTop: 2 },
  summaryDivider: { width: 1, height: 32, backgroundColor: '#CADBCF' },
  summarySpacer: { flex: 1 },
  localBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#D7E9DC', paddingHorizontal: 9, paddingVertical: 7, borderRadius: 20 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.green },
  localBadgeText: { color: palette.green, fontSize: 10, fontWeight: '700' },
  content: { padding: 20, paddingBottom: 42 },
  addCard: { backgroundColor: palette.white, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: palette.line },
  sectionTitle: { color: palette.ink, fontSize: 17, fontWeight: '800' },
  input: { backgroundColor: '#F8FAF8', borderWidth: 1, borderColor: palette.line, borderRadius: 11, paddingHorizontal: 13, paddingVertical: 12, fontSize: 14, color: palette.ink, marginTop: 11 },
  chips: { gap: 7, paddingTop: 10, paddingBottom: 1 },
  quickLabel: { color: palette.muted, fontSize: 9, fontWeight: "800", letterSpacing: 1.2, marginTop: 14 },
  quickChip: { borderWidth: 1, borderColor: "#DDE8E0", paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18, backgroundColor: "#F3F8F4" },
  quickChipText: { color: palette.green, fontSize: 12, fontWeight: "700" },
  chip: { borderWidth: 1, borderColor: palette.line, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 18, backgroundColor: palette.white },
  chipSelected: { borderColor: palette.green, backgroundColor: palette.greenLight },
  chipText: { color: palette.muted, fontSize: 11, fontWeight: '600' },
  chipTextSelected: { color: palette.green },
  twoFields: { flexDirection: 'row', gap: 8 },
  halfInput: { flex: 1, minWidth: 0 },
  primaryButton: { backgroundColor: palette.green, paddingVertical: 14, borderRadius: 12, alignItems: 'center', marginTop: 13 },
  primaryButtonText: { color: palette.white, fontWeight: '800', fontSize: 14 },
  listHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 26, marginBottom: 10 },
  countText: { color: palette.muted, fontSize: 12 },
  emptyState: { alignItems: 'center', padding: 30, backgroundColor: palette.white, borderRadius: 16, borderWidth: 1, borderColor: palette.line },
  emptyIcon: { fontSize: 30, marginBottom: 8 },
  emptyTitle: { color: palette.ink, fontSize: 15, fontWeight: '800', marginBottom: 4 },
  muted: { color: palette.muted, fontSize: 12 },
  storeGroup: { backgroundColor: palette.white, borderRadius: 16, paddingHorizontal: 14, paddingTop: 13, marginBottom: 12, borderWidth: 1, borderColor: palette.line },
  storeHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 9, borderBottomWidth: 1, borderBottomColor: palette.line },
  storeTitle: { color: palette.ink, fontSize: 14, fontWeight: '800' },
  storeCount: { color: palette.muted, fontSize: 11 },
  itemRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F0F3F0', gap: 10 },
  check: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: '#A9B8AE', alignItems: 'center', justifyContent: 'center' },
  checkDone: { backgroundColor: palette.green, borderColor: palette.green },
  checkMark: { color: palette.white, fontSize: 14, fontWeight: '900' },
  itemMain: { flex: 1 },
  itemName: { color: palette.ink, fontSize: 14, fontWeight: '600' },
  itemPurchased: { color: '#929C95', textDecorationLine: 'line-through' },
  itemMeta: { color: palette.muted, fontSize: 11, marginTop: 3 },
  itemBy: { color: '#9AA59E', fontSize: 10, marginTop: 3 },
  removeButton: { width: 25, height: 25, alignItems: 'center', justifyContent: 'center' },
  removeText: { color: '#A1AAA4', fontSize: 23, lineHeight: 24 },
  syncCard: { marginTop: 8, backgroundColor: '#EEF3F7', padding: 15, borderRadius: 15 },
  syncTitle: { color: palette.ink, fontWeight: '800', fontSize: 14 },
  syncCopy: { color: '#63717B', fontSize: 12, lineHeight: 18, marginTop: 5 },
  syncStatus: { color: '#526A7B', fontSize: 9, fontWeight: '800', letterSpacing: 1.2, marginTop: 9 },
  connectionBadge: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 12, backgroundColor: '#D7E9DC', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 20, alignSelf: 'flex-start' },
  connectionText: { color: palette.green, fontSize: 10, fontWeight: '800', marginTop: 8 },
  shareLabel: { color: palette.muted, fontSize: 11, fontWeight: '700', marginTop: 13 },
  shareValue: { color: palette.ink, fontSize: 17, fontWeight: '800', marginTop: 4 },
  pinValue: { color: palette.green, fontSize: 30, fontWeight: '900', letterSpacing: 5, marginTop: 3 },
  secondaryButton: { borderWidth: 1, borderColor: palette.green, paddingVertical: 12, borderRadius: 12, alignItems: 'center', marginTop: 12, backgroundColor: palette.white },
  secondaryButtonText: { color: palette.green, fontSize: 13, fontWeight: '800' },
  joinDivider: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 18 },
  joinLine: { height: 1, flex: 1, backgroundColor: '#D6DEE3' },
  joinOr: { color: palette.muted, fontSize: 9, fontWeight: '800', letterSpacing: 0.7 },
  bottomNote: { color: palette.muted, fontSize: 10, lineHeight: 15, textAlign: 'center', marginTop: 14, paddingHorizontal: 8 }
});