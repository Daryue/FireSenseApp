
import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, Image } from 'react-native';

type Incident = { id:string; ts:number; lat:number; lng:number; note?:string; mediaUri?:string };

export default function IncidentLogs(){
  const [logs,setLogs]=useState<Incident[]>([]);
  useEffect(()=>{
    try{
      const raw = (global as any).localStorage?.getItem('incidents') || '[]';
      const arr = JSON.parse(String(raw));
      setLogs(arr);
    }catch{}
  },[]);
  return (
    <ScrollView contentContainerStyle={{padding:16}}>
      <Text style={{fontSize:22,fontWeight:'900',marginBottom:10}}>INCIDENT LOGS</Text>
      {logs.length===0 && <Text>No logs yet.</Text>}
      {logs.map(l=> (
        <View key={l.id} style={{borderWidth:1,borderRadius:8,padding:10,marginBottom:10, backgroundColor:'#eee'}}>
          <Text style={{fontWeight:'800'}}>FIRE INCIDENT</Text>
          <Text>{new Date(l.ts).toLocaleString()}</Text>
          <Text>{l.lat.toFixed(5)}, {l.lng.toFixed(5)}</Text>
          {l.note? <Text>Note: {l.note}</Text>: null}
          {l.mediaUri? <Image source={{uri:l.mediaUri}} style={{height:120,marginTop:6,borderRadius:6}}/>:null}
        </View>
      ))}
    </ScrollView>
  );
}
