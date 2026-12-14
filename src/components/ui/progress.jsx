import React from 'react';
export function Progress({value=0,className=''}){return <div className={`mt-2 overflow-hidden rounded-full bg-white/10 ${className||'h-2'}`}><div className="h-full bg-cyan-300 transition-all" style={{width:`${Math.max(0,Math.min(100,value))}%`}}/></div>}
