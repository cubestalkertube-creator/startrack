import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {WebSocket} from 'ws';

async function freePort(){const s=http.createServer();s.listen(0,'127.0.0.1');await once(s,'listening');const p=s.address().port;await new Promise(r=>s.close(r));return p;}
test('replies, persistent receipts, voice uploads, private stickers and the browser client work together', {timeout:30000},async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'startrack-chat-'));
  fs.writeFileSync(path.join(dir,'detectable.json'),'[]');
  const web=path.join(dir,'web');fs.mkdirSync(web);fs.writeFileSync(path.join(web,'index.html'),'<title>Startrack</title>');
  fs.writeFileSync(path.join(dir,'private.txt'),'private');
  const port=await freePort(),adminPort=await freePort(),base=`http://127.0.0.1:${port}`;
  let child,logs='',ws;
  const stop=async()=>{if(child?.exitCode===null){child.kill();await once(child,'exit');}};
  const start=async()=>{
    child=spawn(process.execPath,['src/index.js'],{cwd:new URL('..',import.meta.url),env:{...process.env,HOST:'127.0.0.1',PORT:String(port),ADMIN_PORT:String(adminPort),DATA_DIR:dir,WEB_DIR:web,APP_SECRET:'chat-test-secret'},stdio:['ignore','pipe','pipe']});
    child.stdout.on('data',s=>logs+=s);child.stderr.on('data',s=>logs+=s);
    for(let i=0;i<120;i++){if(child.exitCode!==null)throw new Error(logs);try{if((await fetch(base+'/health')).ok)return;}catch{}await new Promise(r=>setTimeout(r,25));}throw new Error(logs);
  };
  t.after(async()=>{ws?.terminate();await stop();fs.rmSync(dir,{recursive:true,force:true});});
  await start();
  const req=async(token,url,body,headers={})=>{const r=await fetch(base+url,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},body:body===undefined?undefined:Buffer.isBuffer(body)?body:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
  const api=async(user,url,body)=>{const r=await req(user?.token||'',url,body);assert.equal(r.status,200,JSON.stringify(r.data));return r.data;};
  const register=username=>api(null,'/api/register',{username,password:'test-password'});
  const a=await register('author'),b=await register('reader'),c=await register('stranger');
  for(const u of [b,c]){await api(a,'/api/friends/request',{username:u.user.username});await api(u,'/api/friends/accept',{userId:a.user.id});}
  ws=new WebSocket(base.replace('http','ws')+'/ws?token='+b.token);await once(ws,'open');
  const events=[];ws.on('message',data=>events.push(JSON.parse(data)));
  const original=await api(a,'/api/dm/messages',{peer:b.user.id,text:'original'});
  const reply=await api(b,'/api/dm/messages',{peer:a.user.id,text:'answer',reply:original.id});
  assert.equal(reply.reply.id,original.id);assert.equal(reply.reply.text,'original');
  const other=await api(a,'/api/dm/messages',{peer:c.user.id,text:'private'});
  const summary = await api(a, '/api/conversations?sync=1');
  assert.equal(summary.delivery, true);
  const last = summary.conversations.find(row => row.key === 'u' + b.user.id);
  assert.equal(last.preview, 'answer');
  assert.equal(last.unread, 1);
  const page = suffix => api(a, '/api/dm/messages?peer=' + b.user.id + '&limit=1&' + suffix);
  assert.deepEqual((await page('before=' + reply.id)).map(m => m.id), [original.id]);
  assert.deepEqual((await page('after=' + original.id)).map(m => m.id), [reply.id]);
  assert.deepEqual(await page('after=' + reply.id), []);
  assert.equal((await req(b.token,'/api/dm/messages',{peer:a.user.id,text:'leak',reply:other.id})).status,400);
  let history=await api(a,'/api/dm/messages?peer='+b.user.id);assert.equal(history.at(-1).reply.id,original.id);
  await api(a,'/api/messages/delete',{id:original.id});
  history=await api(b,'/api/dm/messages?peer='+a.user.id);assert.equal(history.at(-1).reply.deleted,true);
  assert.equal((await req(c.token,'/api/messages/read',{peer:a.user.id,id:reply.id})).status,400);
  await api(a,'/api/messages/read',{peer:b.user.id,id:reply.id});
  await new Promise(r=>setTimeout(r,30));assert.ok(events.some(e=>e.type==='message_read'&&e.user===a.user.id&&e.id===reply.id));
  const rows=await api(b,'/api/messages/reads?peer='+a.user.id);assert.equal(rows.find(r=>r.uid===a.user.id).last,reply.id);
  const group=await api(a,'/api/groups/create',{users:[b.user.id]});
  const gm=await api(a,'/api/group/messages',{group:group.id,text:'group'});
  const gr=await api(b,'/api/group/messages',{group:group.id,text:'group reply',reply:gm.id});assert.equal(gr.reply.id,gm.id);
  assert.equal((await req(c.token,'/api/messages/reads?group='+group.id)).status,404);
  const { thread } = await api(a, '/api/threads', { messageId: gm.id, title: 'Набор' });
  const postPoll = { group: group.id, question: 'Когда?', options: ['Сейчас', 'Вечером'] };
  await api(a, '/api/groups/settings', { group: group.id, perms: { send_messages: false } });
  for (const [url, body] of [
    ['/api/threads', { messageId: gr.id }],
    ['/api/threads/' + thread.id + '/messages', { text: 'reply' }],
    ['/api/polls', postPoll],
    ['/api/messages/forward', { id: gm.id, toGroup: group.id }],
  ]) assert.equal((await req(b.token, url, body)).status, 403);
  const groupFile = () => req(b.token, '/api/dm/file?group=' + group.id + '&name=test.txt', Buffer.from('example'), { 'Content-Type': 'text/plain' });
  assert.equal((await groupFile()).status, 403);
  const { poll } = await api(a, '/api/polls', postPoll);
  assert.equal((await req(a.token, '/api/messages/edit', { id: poll.messageId, text: 'changed' })).status, 400);
  await api(a, '/api/groups/settings', { group: group.id, perms: { send_messages: true, send_media: false } });
  assert.equal((await groupFile()).status, 403);
  await api(a, '/api/groups/settings', { group: group.id, perms: { send_messages: true, send_media: true } });
  assert.equal((await groupFile()).status, 200);
  assert.equal((await api(b, '/api/threads/' + thread.id + '/messages', { text: 'reply' })).messageCount, 1);
  const voice=await req(a.token,`/api/dm/file?peer=${b.user.id}&media=voice&reply=${reply.id}&name=voice.webm`,Buffer.from('voice-test'),{'Content-Type':'audio/webm;codecs=opus'});
  assert.equal(voice.status,200);assert.equal(voice.data.file.type,'audio/webm');assert.equal(voice.data.file.media,'voice');assert.equal(voice.data.reply.id,reply.id);
  assert.equal((await api(b,'/api/dm/messages?peer='+a.user.id)).at(-1).file.media,'voice');
  const forward = { id: voice.data.id, toPeer: c.user.id };
  assert.equal((await req(c.token, '/api/messages/forward', { id: voice.data.id, toPeer: a.user.id })).status, 404);
  const { message: forwarded } = await api(a, '/api/messages/forward', forward);
  assert.ok(forwarded.file, 'forwarding must preserve the actual attachment');
  assert.notEqual(forwarded.file.id, voice.data.file.id);
  assert.equal(forwarded.file.media, 'voice');
  const file = (user, id) => fetch(base + '/api/files/' + id, { headers: { Authorization: 'Bearer ' + user.token } });
  assert.equal((await file(c, voice.data.file.id)).status, 404);
  assert.equal((await file(b, forwarded.file.id)).status, 404);
  await api(a, '/api/messages/delete', { id: voice.data.id });
  assert.equal(await (await file(c, forwarded.file.id)).text(), 'voice-test');
  const fwdHistory = await api(c, '/api/dm/messages?peer=' + a.user.id);
  assert.equal(fwdHistory.at(-1).forwardedFrom, voice.data.id);
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
  const upload=await req(a.token,'/api/stickers/upload?name=custom',png,{'Content-Type':'image/png'});assert.equal(upload.status,200);const s=upload.data[0];
  assert.equal((await api(b,'/api/stickers')).length,0);
  assert.equal((await req(b.token,'/api/stickers/send',{peer:a.user.id,id:s.id})).status,404);
  assert.equal((await fetch(`${base}/api/stickers/${s.id}?token=${b.token}`)).status,404);
  const sent=await api(a,'/api/stickers/send',{peer:b.user.id,id:s.id});assert.equal(sent.file.media,'sticker');
  assert.equal((await fetch(`${base}/api/files/${sent.file.id}?token=${b.token}`)).status,200);
  await api(a,'/api/stickers/delete',{id:s.id});
  assert.equal((await fetch(`${base}/api/files/${sent.file.id}?token=${b.token}`)).status,200,'deleting a library sticker preserves sent messages');
  const convs=await api(b,'/api/conversations');assert.ok(convs.find(r=>r.key==='u'+a.user.id).unread>0);
  await api(b,'/api/messages/read',{peer:a.user.id,id:sent.id});
  await api(b,'/api/messages/read',{peer:a.user.id,id:reply.id}); // Cursor never moves backwards.
  assert.equal((await api(b,'/api/messages/reads?peer='+a.user.id)).find(r=>r.uid===b.user.id).last,sent.id);
  ws.send(JSON.stringify({ type: 'ping', at: 1234 }));
  for (let i = 0; i < 40 && !events.some(e => e.type === 'pong'); i++) await new Promise(r => setTimeout(r, 20));
  assert.ok(events.some(e => e.type === 'pong' && e.at === 1234));

  const { server } = await api(a, '/api/servers', { name: 'Рейд' });
  const channel = server.channels.find(ch => ch.type === 'text').id;
  const channelUrl = '/api/channels/' + channel + '/messages';
  const sends = [
    ['/api/dm/messages', { peer: b.user.id, text: 'one', clientId: 'client-message-01' }],
    ['/api/group/messages', { group: group.id, text: 'two', clientId: 'client-message-02' }],
    [channelUrl, { text: 'three', clientId: 'client-message-03' }],
  ];
  const ids = [];
  for (const [path, body] of sends) {
    const [first, repeated] = await Promise.all([api(a, path, body), api(a, path, body)]);
    const id = (first.message ?? first).id;
    assert.equal((repeated.message ?? repeated).id, id, path);
    assert.equal((first.message ?? first).clientId, body.clientId);
    assert.equal((await req(a.token, path, { ...body, text: 'changed' })).status, 409);
    ids.push(id);
  }
  assert.equal((await req(a.token, '/api/dm/messages', { ...sends[0][1], peer: c.user.id })).status, 409);
  await api(b, '/api/messages/read', { peer: a.user.id, id: ids[0] });
  const uploadUrl = '/api/dm/file?name=clip.webm&media=voice&channel=' + channel + '&reply=' + ids[2];
  const clip = Buffer.from('voice in a server');
  const headers = { 'Content-Type': 'audio/webm' };
  assert.equal((await req(c.token, uploadUrl, clip, headers)).status, 404);
  const uploadOnce = uploadUrl + '&clientId=client-upload-01';
  const [attachment, concurrent] = await Promise.all([req(a.token, uploadOnce, clip, headers), req(a.token, uploadOnce, clip, headers)]);
  assert.equal(concurrent.status, 200, JSON.stringify(concurrent.data));
  assert.equal(concurrent.data.id, attachment.data.id);
  assert.equal(concurrent.data.file.id, attachment.data.file.id);
  assert.equal((await req(a.token, uploadOnce, Buffer.from('longer than before'), headers)).status, 409);
  for (const dest of ['peer=' + b.user.id, 'group=' + group.id]) {
    const clientId = 'file-' + dest.replace('=', '-').padEnd(12, '0');
    const url = '/api/dm/file?name=guide.txt&clientId=' + clientId + '&' + dest;
    const sent = await req(a.token, url, clip, headers);
    const repeated = await req(a.token, url, clip, headers);
    assert.equal(sent.status, 200, JSON.stringify(sent.data));
    assert.equal(sent.data.clientId, clientId);
    assert.equal(sent.data.id, repeated.data.id);
    assert.equal(sent.data.file.id, repeated.data.file.id);
    if (dest.startsWith('peer=')) {
      assert.equal((await api(b,'/api/conversations')).find(r=>r.key==='u'+a.user.id).unread,1);
      await api(b, '/api/messages/read', { peer: a.user.id, id: sent.data.id });
    }
  }
  assert.equal(attachment.status, 200, JSON.stringify(attachment.data));
  assert.equal(attachment.data.reply.text, 'three');
  assert.equal(attachment.data.file.media, 'voice');
  const fileUrl = base + '/api/files/' + attachment.data.file.id;
  assert.equal(await (await fetch(fileUrl + '?token=' + a.token)).text(), clip.toString());
  assert.equal((await fetch(fileUrl + '?token=' + c.token)).status, 404);
  const channelHistory = await api(a, channelUrl);
  assert.equal(channelHistory.messages.filter(m => m.clientId === 'client-upload-01').length, 1);
  assert.equal(channelHistory.messages.at(-1).reply.id, ids[2]);
  assert.equal(channelHistory.messages.at(-1).file.name, 'clip.webm');
  await api(a, '/api/messages/delete', { id: attachment.data.id });
  assert.equal((await fetch(fileUrl + '?token=' + a.token)).status, 404);
  ws.terminate();await stop();await start();
  for (const [i, [path, body]] of sends.entries()) {
    const repeated = await api(a, path, body);
    assert.equal((repeated.message ?? repeated).id, ids[i]);
  }
  assert.equal((await api(b,'/api/conversations')).find(r=>r.key==='u'+a.user.id).unread,0);
  assert.equal((await fetch(base+'/')).status,200);assert.match(await (await fetch(base+'/app')).text(),/Startrack/);
  const script = 'console.log("Startrack");\n'.repeat(400);
  fs.mkdirSync(path.join(web, 'assets'));
  fs.writeFileSync(path.join(web, 'assets', 'app-example.js'), script);
  for (const [accept, encoding] of [['gzip, br', 'br'], ['br;q=0, gzip', 'gzip'], ['identity', null]]) {
    const headers = { 'Accept-Encoding': accept };
    const response = await fetch(base + '/assets/app-example.js', { headers });
    assert.equal(response.headers.get('content-encoding'), encoding);
    assert.match(response.headers.get('vary'), /Accept-Encoding/i);
    assert.match(response.headers.get('content-type'), /javascript/);
    const size = Number(response.headers.get('content-length'));
    assert.ok(encoding ? size > 0 && size < script.length : size === script.length);
    assert.equal(await response.text(), script);
    const head = await fetch(base + '/assets/app-example.js', { method: 'HEAD', headers });
    assert.equal(head.headers.get('content-encoding'), encoding);
    assert.equal(Number(head.headers.get('content-length')), size);
    assert.equal(await head.text(), '');
  }
  assert.notEqual((await fetch(base+'/%2e%2e%2fprivate.txt')).status,200);
  assert.notEqual((await fetch(base+'/..%5cprivate.txt')).status,200);
});
