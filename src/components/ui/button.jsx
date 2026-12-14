import React from 'react';
export function Button({className='',variant='default',...props}){const base='inline-flex items-center justify-center rounded-md px-4 py-2 transition disabled:cursor-not-allowed disabled:opacity-40';const style=variant==='outline'?'border border-white/15 bg-transparent':'border border-transparent';return <button className={`${base} ${style} ${className}`} {...props}/>}
