// Two tiny scripts that run in <head>, before anything is painted, so the page never flashes the wrong
// theme or language. They are plain strings on purpose: nothing here may depend on the visitor's input.

// light or dark: what the visitor chose, else what the device uses
export const THEME_BOOT = `(function(){var t=null;try{t=localStorage.getItem('aerial-theme')}catch(e){}
if(t!=='dark'&&t!=='light')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
document.documentElement.setAttribute('data-theme',t)})();`;

// Language: ?lang= (the links in our emails and legal pages) decides for that page only, else the last choice.
// Someone who reads the site in English and lands on an Italian address (a payment return, an email) is taken to
// the same page in English. An Italian who opens an English link once is not switched to English for good.
// data-foreign shows the "View in English" link to browsers that are not in Italian.
export const LANG_BOOT = `(function(){var d=document.documentElement,p=location.pathname,en=/^\\/en(\\/|$)/.test(p),l=null,
q=new URLSearchParams(location.search).get('lang'),
it=/^it/i.test(navigator.language||'');if(q!=='it'&&q!=='en')q=null;
try{l=localStorage.getItem('aerial-lang');if(en&&!l&&!it&&!q)localStorage.setItem('aerial-lang','en')}catch(e){}
if(!en&&(q||l)==='en')location.replace('/en'+(p==='/'?'':p)+location.search+location.hash);
else if(en&&q==='it')location.replace((p.replace(/^\\/en/,'')||'/')+location.search+location.hash);
else if(!en&&!l&&!q&&!it)d.setAttribute('data-foreign','')})();`;
