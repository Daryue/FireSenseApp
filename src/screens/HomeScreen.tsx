
import React, { useState } from 'react';
import { View, Text, Pressable, Image, Alert, TextInput } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { getCurrentLocation } from '../services/location';
import { canSendAlert, markAlert } from '../services/rateLimiter';
import * as ImagePicker from 'expo-image-picker';

type Incident = { id:string; ts:number; lat:number; lng:number; note?:string; mediaUri?:string };

export default function Home(){
  const nav = useNavigation<any>();
  const [media,setMedia]=useState<any>();
  const [note,setNote]=useState('');

  const sendAlert = async()=>{
    const gate = await canSendAlert(60000);
    if(!gate.allowed){ return Alert.alert('Rate limited',`Please wait ${Math.ceil(gate.remaining/1000)}s`); }
    const loc = await getCurrentLocation().catch(()=>null);
    if(!loc) return Alert.alert('Location required');
    let uri = media?.uri;
    if(!uri){
      const r = await ImagePicker.launchCameraAsync({ mediaTypes: ImagePicker.MediaTypeOptions.All, quality:0.6 });
      if(!r.canceled) uri = r.assets[0].uri;
    }
    const inc: Incident = { id:String(Date.now()), ts: Date.now(), lat: loc.lat, lng: loc.lng, note, mediaUri: uri };
    // Persist in simple global (for demo). Replace with Firestore in production.
    const key = 'incidents';
    const current = JSON.parse(String((global as any).localStorage?.getItem(key) || '[]'));
    current.unshift(inc);
    (global as any).localStorage = (global as any).localStorage || new Map();
    (global as any).localStorage.setItem = (k:string,v:string)=>{ (global as any)[k]=v };
    (global as any).localStorage.getItem = (k:string)=> (global as any)[k];
    (global as any).localStorage.setItem(key, JSON.stringify(current));
    await markAlert();
    Alert.alert('Alert sent', 'Responders notified.');
    setMedia(undefined); setNote('');
  };

  const pickMedia = async()=>{
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.All });
    if(!r.canceled) setMedia(r.assets[0]);
  };

  return (
    <View style={{flex:1,padding:16}}>
      <Text style={{fontSize:28,fontWeight:'900',marginBottom:10}}>FIRE SENSE</Text>
      <Pressable onPress={sendAlert} style={{alignSelf:'center',width:140,height:140,borderRadius:70,backgroundColor:'#d33',alignItems:'center',justifyContent:'center',marginVertical:10}}>
        <Text style={{fontWeight:'900',color:'#fff'}}>SEND ALERT</Text>
      </Pressable>
      <Text style={{textAlign:'center',marginBottom:8}}>Tap to automatically notify CACAG</Text>

      <Text style={{fontWeight:'800',marginTop:8}}>UPLOAD EVIDENCE</Text>
      <View style={{flexDirection:'row',alignItems:'center', gap:12}}>
        <Pressable onPress={pickMedia} style={{padding:8,borderWidth:1,borderRadius:6}}><Text>UPLOAD ATTACHMENT</Text></Pressable>
        {media? <Image source={{uri:media.uri}} style={{width:80,height:80,borderRadius:6}}/>: <View/>}
      </View>

      <Text style={{fontWeight:'800',marginTop:12}}>ADD NOTE</Text>
      <TextInput value={note} onChangeText={setNote} placeholder='Short description' style={{borderWidth:1,padding:8,borderRadius:6}} />

      <Pressable onPress={()=>nav.navigate('Logs')} style={{marginTop:16,alignSelf:'flex-start',padding:10,borderWidth:1,borderRadius:6}}>
        <Text>INCIDENT LOGS</Text>
      </Pressable>
    </View>
  );
}
