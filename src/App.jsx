import React,{useEffect,useState} from 'react';
import {supabase,configured} from './lib/supabase';
const BUCKET='dynamic-images';
const hex= b=>Array.from(new Uint8Array(b)).map(x=>x.toString(16).padStart(2,'0')).join('');
async function digest(s){return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));}
async function makeMessageBlob(text){
 const lines=text.split(/\n+/).map(x=>x.trim()).filter(Boolean);
 if(!lines.length)throw Error('请先输入内容');
 const width=900,pad=56,gap=24,lineH=54,maxText=width-pad*2-100;
 const probe=document.createElement('canvas').getContext('2d');probe.font='36px sans-serif';
 const wrapped=lines.map(line=>{const out=[];let row='';for(const ch of line){if(probe.measureText(row+ch).width>maxText&&row){out.push(row);row=ch;}else row+=ch;}if(row)out.push(row);return out;});
 const heights=wrapped.map(a=>Math.max(88,a.length*lineH+36));
 const height=pad*2+heights.reduce((a,b)=>a+b,0)+gap*(lines.length-1);
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext('2d');ctx.fillStyle='#f3f5f7';ctx.fillRect(0,0,width,height);
 let y=pad;
 wrapped.forEach((rows,i)=>{const boxW=Math.min(maxText+64,Math.max(210,Math.max(...rows.map(t=>probe.measureText(t).width))+64));const x=width-pad-boxW;const h=heights[i];ctx.fillStyle='#d9f2d0';ctx.beginPath();ctx.roundRect(x,y,boxW,h,22);ctx.fill();ctx.fillStyle='#202124';ctx.font='36px sans-serif';ctx.textAlign='left';rows.forEach((row,j)=>ctx.fillText(row,x+32,y+52+j*lineH));y+=h+gap;});
 return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('内容图片生成失败')),'image/jpeg',.92));
}
async function makeImageBlob(file, text=''){
 if(!text.trim())return file;
 const objectUrl=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=objectUrl;
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;});
  const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
  const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
  ctx.fillStyle='rgba(0,0,0,.55)';ctx.fillRect(0,canvas.height-100,canvas.width,100);
  ctx.fillStyle='white';ctx.font=Math.max(28,canvas.width*.045)+'px sans-serif';ctx.fillText(text,24,canvas.height-38);
  return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('图片处理失败')),'image/jpeg',.92));
 }finally{URL.revokeObjectURL(objectUrl);}
}
function App(){
 const [shareUrl,setShareUrl]=useState('');
 const [session,setSession]=useState(null),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[msg,setMsg]=useState(''),[items,setItems]=useState([]),[title,setTitle]=useState('我的图片'),[file,setFile]=useState(null),[preview,setPreview]=useState(''),[overlay,setOverlay]=useState(''),[messageText,setMessageText]=useState(''),[busy,setBusy]=useState(false);
 const [editId,setEditId]=useState(null),[editTitle,setEditTitle]=useState(''),[editFile,setEditFile]=useState(null),[editPreview,setEditPreview]=useState(''),[editOverlay,setEditOverlay]=useState(''),[editMessageText,setEditMessageText]=useState('');
 const token=location.pathname.startsWith('/view/')?decodeURIComponent(location.pathname.slice(6)):'';
 const [shared,setShared]=useState(null);
 useEffect(()=>{if(!configured)return;supabase.auth.getSession().then(({data})=>setSession(data.session));const {data:{subscription}}=supabase.auth.onAuthStateChange((_e,s)=>setSession(s));return()=>subscription.unsubscribe();},[]);
 useEffect(()=>{if(token){fetchView();}else if(session){loadItems();}},[token,session]);
 async function fetchView(){try{const {data,error}=await supabase.functions.invoke('dynamic-image-view',{body:{token}});if(error){let detail='';try{detail=await error.context?.json().then(x=>x.error||JSON.stringify(x)).catch(()=> '');}catch{}throw Error(detail||error.message||'暂时无法打开图片');}if(!data?.signedUrl)throw Error(data?.error||'分享链接无效或已失效');setShared(data);}catch(e){setMsg(e.message||'暂时无法打开图片');}}
 async function loadItems(){const {data,error}=await supabase.from('dynamic_images').select('id,title,current_object_path,created_at').order('created_at',{ascending:false});if(error)setMsg(error.message);else setItems(data||[]);}
 async function login(e){e.preventDefault();setBusy(true);setMsg('');const {error}=await supabase.auth.signInWithPassword({email,password});setBusy(false);setMsg(error?error.message:'登录成功');}
 async function upload(){
  if(!file&&!messageText.trim())return setMsg('请先选择图片，或输入消息内容');
  setBusy(true);setMsg('正在保存图片…');
  try{
   const user=(await supabase.auth.getUser()).data.user;if(!user)throw Error('请先登录');
   const id=crypto.randomUUID(),path=user.id+'/'+id+'/'+Date.now()+'.jpg';
   const blob=messageText.trim()?await makeMessageBlob(messageText):await makeImageBlob(file,overlay);
   const {error:upErr}=await supabase.storage.from(BUCKET).upload(path,blob,{contentType:'image/jpeg'});if(upErr)throw upErr;
   const raw=Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x=>x.toString(16).padStart(2,'0')).join('');const hash=await digest(raw);
   const {error:dbErr}=await supabase.from('dynamic_images').insert({id,owner_id:user.id,title,current_object_path:path,share_token_hash:hash});if(dbErr)throw dbErr;
   const {error:vErr}=await supabase.from('dynamic_image_versions').insert({image_id:id,owner_id:user.id,object_path:path});if(vErr)throw vErr;
   const url=location.origin+'/view/'+raw;setShareUrl(url);setMsg('保存成功！现在可以直接点击“分享到微信”');setFile(null);setPreview('');setMessageText('');await loadItems();
  }catch(e){setMsg(e.message||'保存失败');}finally{setBusy(false);}
 }
 function beginEdit(item){setEditId(item.id);setEditTitle(item.title||'');setEditFile(null);setEditPreview('');setEditOverlay('');setEditMessageText('');setMsg('');}
 function cancelEdit(){setEditId(null);setEditFile(null);setEditPreview('');}
 async function saveEdit(){
  if(!editId)return;
  if(!editFile&&!editMessageText.trim())return setMsg('请先选择新图片，或输入新的消息内容');
  setBusy(true);setMsg('正在更新图片…');
  let uploadedPath='';
  try{
   const user=(await supabase.auth.getUser()).data.user;if(!user)throw Error('登录状态已失效，请重新登录');
   const path=user.id+'/'+editId+'/'+Date.now()+'-'+crypto.randomUUID()+'.jpg';uploadedPath=path;
   const blob=editMessageText.trim()?await makeMessageBlob(editMessageText):await makeImageBlob(editFile,editOverlay);
   const {error:upErr}=await supabase.storage.from(BUCKET).upload(path,blob,{contentType:'image/jpeg'});if(upErr)throw upErr;
   const {data:updated,error:updateErr}=await supabase.from('dynamic_images').update({title:editTitle.trim()||'我的图片',current_object_path:path}).eq('id',editId).eq('owner_id',user.id).select('id').maybeSingle();
   if(updateErr)throw updateErr;if(!updated)throw Error('没有更新成功，请确认你仍是这张图片的管理员');
   const {error:versionErr}=await supabase.from('dynamic_image_versions').insert({image_id:editId,owner_id:user.id,object_path:path});
   if(versionErr)throw Error('图片已更新，但版本记录写入失败：'+versionErr.message);
   setMsg('更新成功！原来的分享链接不变，对方再次打开即可看到新图片。');cancelEdit();await loadItems();
  }catch(e){setMsg(e.message||'更新失败');}finally{setBusy(false);}
 }
 async function copy(s){try{await navigator.clipboard.writeText(s);setMsg('链接已复制，可以发到微信');}catch{setMsg('请长按链接复制：'+s)}}
 async function shareToWechat(){if(!shareUrl)return;try{if(navigator.share){await navigator.share({url:shareUrl});setMsg('已打开系统分享菜单，请选择微信和好友');}else{await copy(shareUrl);setMsg('当前浏览器不支持直接分享，链接已复制；可在微信粘贴发送。');}}catch(e){if(e.name!=='AbortError')setMsg('分享未能启动，请尝试复制链接。');}}
 async function choose(f){setFile(f);setPreview(f?URL.createObjectURL(f):'');}
 function chooseEdit(f){setEditFile(f);setEditPreview(f?URL.createObjectURL(f):'');}
 if(!configured)return <main className="wrap"><h1>动态图片</h1><p>还差一步：配置 Supabase 公钥后即可连接你的数据库。</p><p>请在部署平台设置 VITE_SUPABASE_URL 和 VITE_SUPABASE_ANON_KEY。</p></main>;
 if(token)return <main className="viewer">{shared?<img src={shared.signedUrl} alt="消息内容"/>:<div className="loading">{msg||'正在打开图片…'}</div>}</main>;
 return <main className="wrap"><header><div><h1>动态图片</h1><p>编辑内容并生成固定入口；更新后原入口不变</p></div>{session&&<button className="ghost" onClick={()=>supabase.auth.signOut()}>退出</button>}</header>
 {!session?<form className="panel" onSubmit={login}><h2>管理员登录</h2><label>邮箱<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="你的 Supabase 登录邮箱"/></label><label>密码<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required placeholder="登录密码"/></label><button disabled={busy}>登录</button><small>请使用你在 Supabase 身份验证中创建的账号。</small></form>:<><section className="panel"><h2>制作消息图片</h2><label>图片标题<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="给图片起个名字"/></label><label className="picker">选择照片<input type="file" accept="image/*" onChange={e=>choose(e.target.files?.[0])}/></label>{preview&&<img className="preview" src={preview} alt="新图片预览"/>}<label>制作消息内容（每一行生成一个气泡）<textarea value={messageText} onChange={e=>setMessageText(e.target.value)} rows="5" placeholder="输入你要展示的内容；每行一个气泡。"/></label><small>输入消息内容后可直接生成图片；也可以继续上传普通照片。</small><label>添加图片文字（可留空）<input value={overlay} onChange={e=>setOverlay(e.target.value)} placeholder="输入要显示在图片底部的文字"/></label><button onClick={upload} disabled={busy||(!file&&!messageText.trim())}>{busy?'处理中…':'保存并生成分享链接'}</button>{shareUrl&&<button type="button" onClick={shareToWechat} className="share-button">分享到微信</button>}</section>
 <section className="panel"><h2>我的图片</h2>{items.length===0?<p className="muted">还没有保存的图片。</p>:items.map(x=><article className="item" key={x.id}><b>{x.title}</b><span>{x.created_at?new Date(x.created_at).toLocaleString():''}</span><button type="button" className="ghost" onClick={()=>beginEdit(x)}>替换图片</button>{editId===x.id&&<div className="edit-panel"><h3>更新这张图片</h3><label>图片标题<input value={editTitle} onChange={e=>setEditTitle(e.target.value)}/></label><label className="picker">选择新的照片<input type="file" accept="image/*" onChange={e=>chooseEdit(e.target.files?.[0])}/></label>{editPreview&&<img className="preview" src={editPreview} alt="替换图片预览"/>}<label>更新消息内容（每一行生成一个气泡）<textarea value={editMessageText} onChange={e=>setEditMessageText(e.target.value)} rows="5" placeholder="输入新内容；每行一个气泡。"/></label><label>添加图片文字（可留空）<input value={editOverlay} onChange={e=>setEditOverlay(e.target.value)} placeholder="输入要显示在图片底部的文字"/></label><button type="button" onClick={saveEdit} disabled={busy||(!editFile&&!editMessageText.trim())}>{busy?'正在更新…':'确认替换，保留原分享链接'}</button><button type="button" className="ghost" onClick={cancelEdit} disabled={busy}>取消</button></div>}</article>)}</section></>}
 {msg&&<p className="message">{msg}</p>}<footer>这是独立的消息内容图片页，不是微信原生聊天记录。更新后，原入口再次打开会显示最新版本。</footer></main>
}
export default App;
