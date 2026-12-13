import {useEffect,useRef,useState} from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import {Plus,Search,PanelLeft,Send,Square,Image as Img,Trash2,Pencil,Copy,Moon,Sun,X,Brain,Globe} from 'lucide-react'
import {api,stream,Conv,Msg,Model} from './api'

const group=(c:Conv)=>{const d=(Date.now()-new Date(c.updated_at).getTime())/864e5;return d<1?'Today':d<2?'Yesterday':d<7?'Previous 7 Days':'Older'}
type Att={id:string;filename:string;url:string}

const localIso=()=>{const d=new Date(),o=-d.getTimezoneOffset(),p=(n:number)=>String(Math.abs(n)).padStart(2,'0')
 return new Date(d.getTime()+o*60000).toISOString().slice(0,19)+(o>=0?'+':'-')+p(Math.trunc(o/60))+':'+p(o%60)}
const UI_V='0.4.0'
function Dots(){return <span className="inline-flex gap-1 py-2">{[0,1,2].map(i=><span key={i} className="h-2 w-2 rounded-full bg-neutral-400 animate-bounce" style={{animationDelay:`${i*150}ms`}}/>)}</span>}
function Favicon({d}:{d:string}){const [bad,setBad]=useState(false)
 return bad?<Globe size={12} className="text-neutral-500"/>:<img src={`/api/favicon?domain=${encodeURIComponent(d)}`} className="h-3 w-3" onError={()=>setBad(true)}/>}

export default function App(){
 const [convs,setConvs]=useState<Conv[]>([]);const [active,setActive]=useState(()=>'tmp-'+Date.now())
 const [chats,setChats]=useState<Record<string,Msg[]>>({});const [models,setModels]=useState<Model[]>([]);const [model,setModel]=useState('')
 const [input,setInput]=useState('');const [atts,setAtts]=useState<Att[]>([]);const [streaming,setStreaming]=useState<string[]>([])
 const [q,setQ]=useState('');const [think,setThink]=useState(false);const [dark,setDark]=useState(true);const [open,setOpen]=useState(true);const [err,setErr]=useState('')
 const ctls=useRef<Record<string,AbortController>>({});const activeRef=useRef(active);const end=useRef<HTMLDivElement>(null)
 activeRef.current=active
 const msgs=chats[active]||[];const busy=streaming.includes(active);const isNew=active.startsWith('tmp-')
 const cur=models.find(m=>m.name===model)
 const canImg=model==='auto'?models.some(m=>m.vision):!!cur?.vision;const canThink=model==='auto'?models.some(m=>m.thinking):!!cur?.thinking
 const refresh=(s=q)=>api.convs(s).then(setConvs).catch(()=>{})
 useEffect(()=>{api.models().then(m=>{setModels(m);setModel(x=>x||'auto');if(!m.length)setErr('No models installed. Run: docker compose exec ollama ollama pull llama3.2')}).catch(e=>setErr(e.message))},[])
 useEffect(()=>{document.documentElement.classList.toggle('dark',dark)},[dark])
 const [apiV,setApiV]=useState('')
 useEffect(()=>{fetch('/api/health').then(r=>r.json()).then(d=>setApiV(d.version||'?')).catch(()=>{})},[])
 useEffect(()=>{const t=setTimeout(()=>refresh(q),250);return()=>clearTimeout(t)},[q])
 useEffect(()=>{end.current?.scrollIntoView({behavior:'smooth'})},[chats,active])

 const openConv=async(id:string)=>{setErr('');setActive(id);if(streaming.includes(id))return
  const c=await api.get(id);setChats(x=>({...x,[id]:c.messages}));if(c.model)setModel(c.model)}
 const newChat=()=>{setActive('tmp-'+Date.now());setAtts([]);setErr('')}
 const addFiles=async(files:FileList|File[])=>{
  if(!canImg){setErr(`"${model}" cannot read images. Pick a vision model (e.g. llava, llama3.2-vision).`);return}
  for(const f of Array.from(files)){try{const a=await api.upload(f);setAtts(x=>[...x,{id:a.id,filename:a.filename,url:URL.createObjectURL(f)}])}catch(e:any){setErr(e.message)}}}
 const send=async(text=input)=>{
  if(!text.trim()||busy||!model)return
  if(atts.length&&!canImg){setErr(`"${model}" cannot read images.`);return}
  setErr('');let k=active;const ids=atts.map(a=>a.id);setInput('');setAtts([])
  const ac=new AbortController();ctls.current[k]=ac
  setChats(c=>({...c,[k]:[...(c[k]||[]),{id:'u'+Date.now(),role:'user',content:text},{id:'a'+Date.now(),role:'assistant',content:''}]}))
  setStreaming(s=>[...s,k])
  const fail=(msg:string)=>{if(activeRef.current===k)setErr(msg)}
  const buf={c:'',t:''};let timer:any=0
  const flush=()=>{timer=0;const {c,t}=buf;buf.c=buf.t='';if(!c&&!t)return;const kk=k
   setChats(s=>({...s,[kk]:(s[kk]||[]).map((x,i,a)=>i===a.length-1?{...x,content:x.content+c,thinking:(x.thinking||'')+t}:x)}))}
  const queue=()=>{if(!timer)timer=setTimeout(flush,60)}
  const setMeta=(kk:string,p:any)=>setChats(s=>({...s,[kk]:(s[kk]||[]).map((x,i,a)=>i===a.length-1?{...x,meta:{...x.meta,...p}}:x)}))
  try{await stream({conversation_id:k.startsWith('tmp-')?null:k,model,content:text,attachment_ids:ids,think,tz:Intl.DateTimeFormat().resolvedOptions().timeZone,client_time:localIso()},ac.signal,(ev,d)=>{
   if(ev==='meta'){const old=k,cid=d.conversation_id as string
    if(old!==cid){flush();k=cid;ctls.current[cid]=ac;delete ctls.current[old]
     setChats(s=>{const {[old]:v,...r}=s;return {...r,[cid]:v}});setStreaming(s=>s.map(x=>x===old?cid:x));setActive(a=>a===old?cid:a)}
    refresh()}
   if(ev==='token'){buf.c+=d.t;queue()}
   if(ev==='thinking'){buf.t+=d.t;queue()}
   if(ev==='route')setMeta(k,{model:d.model,search:d.search,query:d.query,off:d.off})
   if(ev==='sources')setMeta(k,{sources:d.results,failed:d.failed})
   if(ev==='error')fail(d.message)})}
  catch(e:any){if(e.name!=='AbortError')fail(e.message)}
  clearTimeout(timer);flush();delete ctls.current[k];setStreaming(s=>s.filter(x=>x!==k));refresh()}
 const rename=async(c:Conv)=>{const t=window.prompt('Rename chat',c.title);if(t?.trim()){await api.rename(c.id,t.trim());refresh()}}
 const del=async(c:Conv)=>{if(!window.confirm('Delete this chat?'))return;ctls.current[c.id]?.abort();await api.del(c.id);setChats(s=>{const {[c.id]:_,...r}=s;return r});if(active===c.id)newChat();refresh()}
 const groups=['Today','Yesterday','Previous 7 Days','Older'].map(g=>[g,convs.filter(c=>group(c)===g)] as const).filter(([,l])=>l.length)

 return <div className="flex h-screen bg-white text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100"
   onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();addFiles(e.dataTransfer.files)}}>
  {open&&<aside className="w-72 shrink-0 flex flex-col border-r border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 p-3 gap-3">
   <div className="flex items-center justify-between"><span className="font-semibold">LocalAI Studio</span>
    <button onClick={()=>setOpen(false)} title="Collapse"><PanelLeft size={18}/></button></div>
   <button onClick={newChat} className="flex items-center gap-2 rounded-lg border border-neutral-300 dark:border-neutral-700 px-3 py-2 text-sm hover:bg-neutral-200 dark:hover:bg-neutral-800"><Plus size={16}/>New chat</button>
   <div className="flex items-center gap-2 rounded-lg bg-neutral-200/60 dark:bg-neutral-800 px-3 py-2 text-sm"><Search size={14}/>
    <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search chats" className="bg-transparent outline-none w-full"/></div>
   <nav className="flex-1 overflow-y-auto space-y-3">
    {groups.map(([g,list])=><div key={g}><div className="px-2 text-xs text-neutral-500 mb-1">{g}</div>
     {list.map(c=><div key={c.id} onClick={()=>openConv(c.id)} className={`group flex items-center justify-between rounded-lg px-2 py-1.5 text-sm cursor-pointer hover:bg-neutral-200 dark:hover:bg-neutral-800 ${active===c.id?'bg-neutral-200 dark:bg-neutral-800':''}`}>
      <span className="truncate">{c.title}</span>{streaming.includes(c.id)&&<span className="ml-2 h-2 w-2 shrink-0 rounded-full bg-blue-500 animate-pulse group-hover:hidden"/>}
      <span className="hidden group-hover:flex gap-2" onClick={e=>e.stopPropagation()}>
       <button onClick={()=>rename(c)} title="Rename"><Pencil size={14}/></button><button onClick={()=>del(c)} title="Delete"><Trash2 size={14}/></button></span></div>)}</div>)}
    {!groups.length&&<div className="px-2 text-sm text-neutral-500">No chats yet</div>}
   </nav>
   <button onClick={()=>setDark(!dark)} className="flex items-center gap-2 text-sm px-2">{dark?<Sun size={16}/>:<Moon size={16}/>}{dark?'Light':'Dark'} theme</button>
   <div className="px-2 text-xs text-neutral-500">UI v{UI_V} · API v{apiV||'?'}</div>
  </aside>}
  <main className="flex-1 flex flex-col min-w-0">
   <header className="flex items-center gap-3 px-4 py-2 border-b border-neutral-200 dark:border-neutral-800">
    {!open&&<button onClick={()=>setOpen(true)} title="Expand"><PanelLeft size={18}/></button>}
    <select value={model} disabled={busy} onChange={e=>setModel(e.target.value)} title="Model used for your next message"
     className="rounded-lg bg-transparent border border-neutral-300 dark:border-neutral-700 px-2 py-1 text-sm">
     <option value="auto" className="text-black">Auto (smart routing)</option>{models.map(m=><option key={m.name} value={m.name} className="text-black">{m.name}{m.vision?' (vision)':''}</option>)}</select>
    {canThink&&<button onClick={()=>setThink(!think)} title="Let the model think before answering (slower)" className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-sm ${think?'border-blue-500 text-blue-500':'border-neutral-300 dark:border-neutral-700 text-neutral-500'}`}><Brain size={14}/>Thinking {think?'on':'off'}</button>}
   </header>
   <div className={`flex-1 overflow-y-auto ${msgs.length?'':'hidden'}`}>
    <div className="mx-auto max-w-3xl px-4 py-6 space-y-6">
     {msgs.map(m=>m.role==='user'
      ?<div key={m.id} className="flex justify-end"><div className="max-w-[80%] rounded-2xl bg-neutral-200 dark:bg-neutral-800 px-4 py-2 whitespace-pre-wrap">{m.content}</div></div>
      :<div key={m.id}>{m.meta&&<div className="mb-2 flex flex-wrap gap-2 text-xs text-neutral-500">{m.meta.model&&<span className="rounded-full border border-neutral-300 dark:border-neutral-700 px-2 py-0.5">{m.meta.model}</span>}{m.meta.search&&<span className="rounded-full border border-blue-500/50 text-blue-500 px-2 py-0.5">🌐 searched: {m.meta.query}</span>}{m.meta.sources?.length?<span className="inline-flex items-center gap-1 rounded-full border border-neutral-300 dark:border-neutral-700 px-2 py-0.5">Sources:{m.meta.sources.map((s,i)=><a key={i} href={s.url} target="_blank" rel="noreferrer" title={s.title+' — '+s.domain} className="inline-flex h-4 w-4 items-center justify-center overflow-hidden rounded-full bg-white hover:scale-125 transition"><Favicon d={s.domain}/></a>)}</span>:null}{m.meta.off&&<span className="rounded-full border border-amber-500/50 text-amber-500 px-2 py-0.5">⚠ web search is off</span>}{m.meta.failed&&<span className="rounded-full border border-amber-500/50 text-amber-500 px-2 py-0.5">⚠ search returned nothing</span>}</div>}{m.thinking&&<details open={!m.content} className="mb-2 text-sm text-neutral-500"><summary className="cursor-pointer">Thinking…</summary><div className="whitespace-pre-wrap mt-1">{m.thinking}</div></details>}{m.content?<div className="md"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>{m.content}</ReactMarkdown></div>:(busy&&m===msgs[msgs.length-1]?<Dots/>:null)}
        {m.content&&<button onClick={()=>navigator.clipboard.writeText(m.content)} title="Copy" className="mt-1 text-neutral-500 hover:text-neutral-300"><Copy size={14}/></button>}
        {m.status==='stopped'&&<span className="ml-2 text-xs text-neutral-500">stopped</span>}</div>)}
     <div ref={end}/>
    </div></div>
   <div className={msgs.length?'px-4 pb-4':'flex-1 flex flex-col items-center justify-center px-4 pb-16'}>{!msgs.length&&<h1 className="text-3xl font-semibold mb-8">What can I help you with?</h1>}<div className="mx-auto w-full max-w-3xl">
    {err&&<div className="mb-2 rounded-lg bg-red-500/10 text-red-500 text-sm px-3 py-2 flex justify-between">{err}<button onClick={()=>setErr('')}><X size={14}/></button></div>}
    {atts.length>0&&<div className="flex gap-2 mb-2">{atts.map(a=><div key={a.id} className="relative"><img src={a.url} className="h-16 w-16 rounded-lg object-cover"/>
      <button onClick={()=>setAtts(x=>x.filter(y=>y.id!==a.id))} className="absolute -top-1 -right-1 rounded-full bg-neutral-700 text-white p-0.5"><X size={12}/></button></div>)}</div>}
    <div className="flex items-end gap-2 rounded-2xl border border-neutral-300 dark:border-neutral-700 p-2">
     <label title={canImg?'Attach image':'This model has no vision support'} className={`p-2 cursor-pointer ${canImg?'':'opacity-40'}`}><Img size={18}/>
      <input type="file" accept=".jpg,.jpeg,.png,.webp" multiple hidden onChange={e=>{if(e.target.files)addFiles(e.target.files);e.target.value=''}}/></label>
     <textarea value={input} rows={1} onChange={e=>setInput(e.target.value)} placeholder="Message LocalAI Studio"
      onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send()}}} className="flex-1 resize-none bg-transparent outline-none max-h-48 py-2"/>
     {busy?<button onClick={()=>ctls.current[active]?.abort()} title="Stop" className="p-2 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-black"><Square size={16}/></button>
      :<button onClick={()=>send()} disabled={!input.trim()} title="Send" className="p-2 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-black disabled:opacity-30"><Send size={16}/></button>}
    </div></div></div>
  </main></div>
}
