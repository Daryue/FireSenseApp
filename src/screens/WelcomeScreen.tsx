
import React from 'react';
import { View, Text, Pressable } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { useNavigation } from '@react-navigation/native';

export default function Welcome(){
  const nav = useNavigation<any>();
  const bio = async()=>{
    const ok = await LocalAuthentication.authenticateAsync({ promptMessage:'Biometrics Login' });
    if(ok.success) nav.navigate('PinLogin');
  }
  return (
    <View style={{flex:1,padding:24,justifyContent:'center'}}>
      <Text style={{fontSize:36,fontWeight:'900',textAlign:'center',marginBottom:20}}>FIRE SENSE</Text>
      <Pressable onPress={()=>nav.navigate('PinLogin')} style={btn}><Text style={t}>USE PIN</Text></Pressable>
      <Pressable onPress={bio} style={btn}><Text style={t}>BIOMETRICS</Text></Pressable>
      <Pressable onPress={()=>nav.navigate('Register')} style={[btn,{backgroundColor:'#d33'}]}><Text style={t}>REGISTER HERE</Text></Pressable>
    </View>
  );
}
const btn={padding:14,borderWidth:2,borderColor:'#000',borderRadius:8,marginVertical:8,alignItems:'center'} as any;
const t={fontWeight:'800'} as any;
