
import React from 'react';
import { View, Text, Pressable, Alert } from 'react-native';
import PinPad from '../components/PinPad';
import * as SecureStore from 'expo-secure-store';
import { useNavigation } from '@react-navigation/native';
import { useAuthStore } from '../store/auth';

export default function PinLogin(){
  const nav = useNavigation<any>();
  const setUser = useAuthStore(s=>s.setUser);
  const enter = async(pin:string)=>{
    const saved = await SecureStore.getItemAsync('pin');
    if(saved && saved===pin){
      const uid = await SecureStore.getItemAsync('uid') || String(Date.now());
      setUser({ uid });
      nav.reset({index:0,routes:[{name:'AppDrawer'}]});
    } else { Alert.alert('Wrong PIN'); }
  }
  return (
    <View style={{flex:1,alignItems:'center',justifyContent:'center',padding:24}}>
      <Text style={{fontSize:24,fontWeight:'900',marginBottom:10}}>ENTER YOUR PIN</Text>
      <Text style={{marginBottom:20}}>Don’t share your PIN with anyone</Text>
      <PinPad onEnter={enter} />
      <Pressable onPress={()=>nav.goBack()} style={{marginTop:20}}><Text>Back</Text></Pressable>
    </View>
  );
}
