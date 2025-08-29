
import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, Alert, Image, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import { getCurrentLocation } from '../services/location';
import { useAuthStore } from '../store/auth';

export default function Register(){
  const nav = useNavigation<any>();
  const setUser = useAuthStore(s=>s.setUser);
  const [form,set]=useState({ name:'', email:'', phone:'', pin:'', dob:'', idUri:'' });
  const [agree,setAgree]=useState(false);

  const pickId = async()=>{
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images });
    if(!r.canceled){ set(p=>({...p, idUri:r.assets[0].uri})); }
  };

  const register = async()=>{
    if(!agree) return Alert.alert('Agree to terms first');
    if(!form.pin || form.pin.length<4) return Alert.alert('Set a 4+ digit PIN');
    // Age check (>=18)
    const age = form.dob ? Math.floor((Date.now()-new Date(form.dob).getTime())/31557600000) : 0;
    if(age<18) return Alert.alert('Age restricted (18+).');
    const loc = await getCurrentLocation().catch(()=>null);
    const uid = String(Date.now());
    await SecureStore.setItemAsync('uid', uid);
    await SecureStore.setItemAsync('pin', form.pin);
    await SecureStore.setItemAsync('profile', JSON.stringify({ ...form, loc }));
    setUser({ uid, email: form.email, phone: form.phone, displayName: form.name });
    nav.reset({index:0,routes:[{name:'AppDrawer'}]});
  }

  return (
    <ScrollView contentContainerStyle={{padding:24}}>
      <Text style={{fontSize:24,fontWeight:'900',textAlign:'center',marginBottom:10}}>REGISTRATION FORM</Text>
      <Text>PIN NUMBER</Text>
      <TextInput style={inp} value={form.pin} onChangeText={v=>set({...form,pin:v})} keyboardType='numeric' secureTextEntry />
      <Text>EMAIL ADDRESS</Text>
      <TextInput style={inp} value={form.email} onChangeText={v=>set({...form,email:v})} keyboardType='email-address' />
      <Text>CONTACT NUMBER</Text>
      <TextInput style={inp} value={form.phone} onChangeText={v=>set({...form,phone:v})} keyboardType='phone-pad' />
      <Text>DATE OF BIRTH (YYYY-MM-DD)</Text>
      <TextInput style={inp} value={form.dob} onChangeText={v=>set({...form,dob:v})} placeholder='2000-01-01' />
      <Pressable onPress={pickId} style={[btn,{marginTop:8}]}><Text style={bt}>UPLOAD ID (IMAGE)</Text></Pressable>
      {form.idUri? <Image source={{uri:form.idUri}} style={{height:120,marginTop:8,borderRadius:8}}/>:null}
      <View style={{flexDirection:'row',alignItems:'center',marginTop:12}}>
        <Pressable onPress={()=>setAgree(!agree)} style={{width:18,height:18,borderWidth:1,marginRight:8,backgroundColor:agree?'#d33':'#fff'}}/>
        <Text>I AGREE TO THE TERMS AND POLICIES</Text>
      </View>
      <Pressable onPress={register} style={[btn,{backgroundColor:'#d33',marginTop:12}]}><Text style={bt}>REGISTER</Text></Pressable>
    </ScrollView>
  );
}
const inp={borderWidth:1,borderColor:'#ccc',borderRadius:6,padding:10,marginBottom:10} as any;
const btn={padding:12,borderWidth:1,borderColor:'#000',borderRadius:8,alignItems:'center'} as any;
const bt={fontWeight:'800',color:'#000'} as any;
