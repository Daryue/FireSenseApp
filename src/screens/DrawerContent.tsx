
import React from 'react';
import { View, Text, Pressable } from 'react-native';
import ToggleRow from '../components/ToggleRow';
import { useSettings } from '../store/settings';
import { DrawerContentComponentProps } from '@react-navigation/drawer';
import { useAuthStore } from '../store/auth';

export default function DrawerContent(props: DrawerContentComponentProps){
  const s = useSettings();
  const signOut = useAuthStore(a=>a.signOut);
  return (
    <View style={{flex:1,padding:16,paddingTop:40}}>
      <Text style={{fontSize:24,fontWeight:'900',marginBottom:12}}>FIRE SENSE</Text>
      <ToggleRow label='ON NOTIFICATIONS' value={s.notify} onValueChange={v=>s.set({notify:v})} />
      <ToggleRow label='ENABLE SOUNDS' value={s.sound} onValueChange={v=>s.set({sound:v})} />
      <ToggleRow label='SILENT MODE' value={s.silent} onValueChange={v=>s.set({silent:v})} />
      <ToggleRow label='MULTI LANGUAGE' value={s.lang==='fil'} onValueChange={v=>s.set({lang: v? 'fil':'en'})} />
      <Pressable onPress={()=>props.navigation.navigate('Logs')} style={{padding:12,borderWidth:1,borderRadius:8,marginTop:12}}><Text>INCIDENT LOGS</Text></Pressable>
      <View style={{flex:1}}/>
      <Pressable onPress={signOut} style={{padding:12,borderWidth:1,borderRadius:8,backgroundColor:'#eee'}}><Text>LOGOUT</Text></Pressable>
    </View>
  );
}
