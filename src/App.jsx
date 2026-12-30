import React,{useEffect,useState} from 'react';
import {supabase,configured} from './lib/supabase';
const BUCKET='dynamic-images';
const hex= b=>Array.from(new Uint8Array(b)).map(x=>x.toString(16).padStart(2,'0')).join('');
async function digest(s){return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));}
function App(){
 const [session,setSession]=useState(null),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[msg,setMsg]=useState(''),[items,setItems]=useState([]),[title,setTitle]=useState('我的图片'),[file,setFile]=useState(null),[preview,setPreview]=useState(''),[overlay,setOverlay]=useState(''),[busy,setBusy]=useState(false);
 const token=location.pathname.startsWith('/view/')?decodeURIComponent(location.pathname.slice(6)):'';
 const [shared,setShared]=useState(null);
 useEffect(()=>{if(!configured)return;supabase.auth.getSession().then(({data})=>setSession(data.session));const {data:{subscription}}=supabase.auth.onAuthStateChange((_e,s)=>setSession(s));return()=>subscription.unsubscribe();},[]);
 useEffect(()=>{if(token){fetchView();}else if(session){loadItems();}},[token,session]);
 async function fetchView(){try{const {data,error}=await supabase.functions.invoke('dynamic-image-view',{body:{token}});if(error){let detail='';try{detail=await error.context?.json().then(x=>x.error||JSON.stringify(x)).catch(()=> '');}catch{}throw Error(detail||error.message||'暂时无法打开图片');}if(!data?.signedUrl)throw Error(data?.error||'分享链接无效或已失效');setShared(data);}catch(e){setMsg(e.message||'暂时无法打开图片');}}
 async function loadItems(){const {data,error}=await supabase.from('dynamic_images').select('id,title,current_object_path,created_at').order('created_at',{ascending:false});if(error)setMsg(error.message);else setItems(data||[]);}
 async function login(e){e.preventDefault();setBusy(true);setMsg('');const {error}=await supabase.auth.signInWithPassword({email,password});setBusy(false);setMsg(error?error.message:'登录成功');}
 async function upload(){if(!file)return setMsg('请先选择图片');setBusy(true);setMsg('正在保存图片…');try{const user=(await supabase.auth.getUser()).data.user;if(!user)throw Error('请先登录');const id=crypto.randomUUID(),version=Date.now()+'.jpg',path=user.id+'/'+id+'/'+version;
 let blob=file;
 if(overlay.trim()){const img=new Image();img.src=URL.createObjectURL(file);await new Promise((r,j)=>{img.onload=r;img.onerror=j});const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);ctx.fillStyle='rgba(0,0,0,.55)';ctx.fillRect(0,c.height-100,c.width,100);ctx.fillStyle='white';ctx.font=Math.max(28,c.width*.045)+'px sans-serif';ctx.fillText(overlay,24,c.height-38);blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.92));URL.revokeObjectURL(img.src);}
 const {error:upErr}=await supabase.storage.from(BUCKET).upload(path,blob,{contentType:'image/jpeg'});if(upErr)throw upErr;
 const raw=Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x=>x.toString(16).padStart(2,'0')).join('');const hash=await digest(raw);
 const {error:dbErr}=await supabase.from('dynamic_images').insert({id,owner_id:user.id,title,current_object_path:path,share_token_hash:hash});if(dbErr)throw dbErr;
 const {error:vErr}=await supabase.from('dynamic_image_versions').insert({image_id:id,owner_id:user.id,object_path:path});if(vErr)throw vErr;
 const url=location.origin+'/view/'+raw;setMsg('保存成功！分享链接：'+url);await loadItems();}catch(e){setMsg(e.message||'保存失败');}finally{setBusy(false);}}
 async function copy(s){try{await navigator.clipboard.writeText(s);setMsg('链接已复制，可以发到微信');}catch{setMsg('请长按链接复制：'+s)}}
 async function choose(f){setFile(f);setPreview(f?URL.createObjectURL(f):'');}
 if(!configured)return <main className="wrap"><h1>动态图片</h1><p>还差一步：配置 Supabase 公钥后即可连接你的数据库。</p><p>请在部署平台设置 VITE_SUPABASE_URL 和 VITE_SUPABASE_ANON_KEY。</p></main>;
 if(token)return <main className="viewer">{shared?<><img src={shared.signedUrl} alt={shared.title||'分享图片'}/><div className="viewtitle">{shared.title}</div></>:<div className="loading">{msg||'正在打开图片…'}</div>}</main>;
 return <main className="wrap"><header><div><h1>动态图片</h1><p>编辑、保存，再把固定链接发给微信好友</p></div>{session&&<button className="ghost" onClick={()=>supabase.auth.signOut()}>退出</button>}</header>
 {!session?<form className="panel" onSubmit={login}><h2>管理员登录</h2><label>邮箱<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="你的 Supabase 登录邮箱"/></label><label>密码<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required placeholder="登录密码"/></label><button disabled={busy}>登录</button><small>请使用你在 Supabase 身份验证中创建的账号。</small></form>:<><section className="panel"><h2>制作新图片</h2><label>图片标题<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="给图片起个名字"/></label><label className="picker">选择照片<input type="file" accept="image/*" onChange={e=>choose(e.target.files?.[0])}/></label>{preview&&<img className="preview" src={preview}/>}<label>添加图片文字（可留空）<input value={overlay} onChange={e=>setOverlay(e.target.value)} placeholder="输入要显示在图片底部的文字"/></label><button onClick={upload} disabled={busy||!file}>{busy?'处理中…':'保存并生成分享链接'}</button></section><section className="panel"><h2>我的图片</h2>{items.length===0?<p className="muted">还没有保存的图片。</p>:items.map(x=><article className="item" key={x.id}><b>{x.title}</b><span>{x.created_at?new Date(x.created_at).toLocaleString():''}</span></article>)}</section></>}
 {msg&&<p className="message">{msg}</p>}<footer>分享链接打开后显示最新保存版本。访客无需注册。</footer></main>
}
export default App;