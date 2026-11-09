export function setupNavigation(){
 const sidebar=document.querySelector('.sidebar'),toggle=document.querySelector('#mobile-menu'),close=document.querySelector('#sidebar-close'),backdrop=document.querySelector('#menu-backdrop'),app=document.querySelector('.app');
 const mobile=matchMedia('(max-width: 1024px)');let previousFocus=null;
 function sync(){const open=sidebar.classList.contains('open')&&mobile.matches;toggle.setAttribute('aria-expanded',String(open));backdrop.hidden=!open;document.body.classList.toggle('menu-open',open);sidebar.inert=mobile.matches&&!open;app.inert=open;}
 function dismiss({restoreFocus=true}={}){const wasOpen=sidebar.classList.contains('open');sidebar.classList.remove('open');sync();if(wasOpen&&restoreFocus&&mobile.matches)(previousFocus||toggle).focus();}
 function open(){previousFocus=document.activeElement;sidebar.classList.add('open');sync();close.focus();}
 toggle.onclick=()=>sidebar.classList.contains('open')?dismiss():open();close.onclick=()=>dismiss();backdrop.onclick=()=>dismiss();
 document.addEventListener('keydown',e=>{if(!mobile.matches||!sidebar.classList.contains('open'))return;if(e.key==='Escape'){e.preventDefault();dismiss();return}if(e.key==='Tab'){const nodes=[...sidebar.querySelectorAll('a[href],button:not(:disabled),[tabindex="0"]')].filter(el=>el.getClientRects().length);const first=nodes[0],last=nodes.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}});
 sidebar.addEventListener('click',e=>{if(e.target.closest('a, [data-nav], #settings-button'))dismiss()});mobile.addEventListener('change',()=>dismiss({restoreFocus:false}));sync();return {close:dismiss};
}
