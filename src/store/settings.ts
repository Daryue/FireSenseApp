
import { create } from 'zustand';
export const useSettings = create<{notify:boolean;sound:boolean;silent:boolean;lang:'en'|'fil'; set:(p:Partial<any>)=>void}>(set=>({
  notify:true, sound:true, silent:false, lang:'en', set:(p)=>set(p)
}));
