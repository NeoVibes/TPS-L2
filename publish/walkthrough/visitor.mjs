// Browser regressions use the real page and the same isolated contexts as the main walkthrough.
import assert from "node:assert/strict";
import path from "node:path";
import {readFileSync} from "node:fs";
import {inflateSync} from "node:zlib";

export function visitorChecks({open, out, sleep, toScreen}) {
  async function check(url, fn, options = {}) {
    const ready = "window.portableTapePlayer && JSON.parse(document.querySelector('#stage').dataset.test).settled";
    let page;
    const go = async (hash="", condition=ready) => {
      page = await open(url + hash, {width:1180, height:800, ...options});
      await page.waitFor(condition,180);
    };
    const helpers = {
      go, ready, url, sleep,
      snap: (options={}) => page.call(opts=>portableTapePlayer.snapshot(opts),options),
      input: (id,value) => page.call((id,v)=>{
        const el = document.getElementById(id);
        el.value = v;
        el.dispatchEvent(new Event("input",{bubbles:true}));
      },id,value),
      shot: name=>page.screenshot(path.join(out,name+".png")),
      click: selector=>page.click(selector),
      select: (...args)=>page.select(...args),
      wait: (condition=ready,seconds=120)=>page.waitFor(condition,seconds),
      ev: expression=>page.evaluate(expression),
      call: (...args)=>page.call(...args),
    };
    // Some tests start directly at a fragment. Delay creating the page until go().
    const remote = new Proxy({}, {get:(_,name)=> (...args)=>page[name](...args)});
    await fn({...helpers,page:remote});
    assert.deepEqual(page.log.errors,[]);
    await page.done();
  }

  async function demonstrations(url) {
    for(const motion of ['reduce','no-preference']) {
    await check(url,async({go,ready,snap,wait,click,input,select,ev,shot,sleep,page,call})=>{
     const demo=(name)=>"window.portableTapePlayer && window.portableTapePlayer.snapshot().state.demo==='"+name+"'";
     const current='portableTapePlayer.snapshot().state';
     const start=async(name,first=false)=>{
      const hash='#demo='+name;
      if(first)await go(hash,demo(name));else{await call(x=>location.hash=x,hash);await wait(demo(name));}
      assert.equal(await ev('location.hash'),hash);
      const s=await snap();console.log('start',name,s.state.mode,s.state.paused,s.state.speed,s.state.tapePosition,s.bench?.step);
      assert(s.state.paused && s.state.mode==='stop'); assert(await page.visible('#replayDemo'));
     };
     const replay=async()=>{await click('#replayDemo');await sleep(240)};
     if(motion==='reduce'){
      await start('bench',true);
      for(let i=0;i<2;i++){
        await click('#benchGo');await sleep(650);await replay();
        assert.deepEqual((await snap()).bench.completed,[]);
      }
      await click('#benchExit');assert(!(await page.visible('#replayDemo')));
      await start('exploded');await replay();await replay();assert.equal((await snap()).state.view,'exploded');
      await start('tape-path');await sleep(800);await shot('demo-tape');
      for(let i=0;i<2;i++){await replay(); await wait(current+".tapePosition>0"); assert.equal((await snap()).state.mode,'play');}
      await start('bench');await click('#benchExit');
     }
     await start('autostop',motion!=='reduce');
     await wait();await shot('demo-stop-'+motion);
     for(const interrupt of [true,false]){
      await wait();
      // One software-rendered frame can outlast the entire stall. Bound the
      // demo clock's step only during this probe and inspect each real frame
      // in the page, before a trip back to the driver can miss the stroke.
      const stages=await call(async interrupt=>{
       const raf=window.requestAnimationFrame;
       const next=()=>new Promise(resolve=>raf.call(window,resolve));
       await next(); // let the last idle callback retire
       let time=performance.now(), previous;
       window.requestAnimationFrame=fn=>raf.call(window,now=>{
        if(now!==previous){previous=now;time=Math.min(now,time+2000);}
        fn(time);
       });
       const pending=()=>portableTapePlayer.snapshot({appearance:true}).appearanceInvariant.pending.autoStop;
       const click=selector=>document.querySelector(selector).click();
       const stall=async selector=>{
        const start=performance.now();
        click(selector);
        if(selector==='#replayDemo' && pending())throw Error('Replay left the previous stroke running');
        let moving=false;
        while(performance.now()-start<80000){
         await next();
         const s=portableTapePlayer.snapshot().state;
         if(s.mode==='play'){
          moving=true;
          if(s.tapePosition===1 && pending())return;
         }else if(moving)throw Error('PLAY ended without a rendered stall');
        }
        throw Error('No stall after '+selector);
       };
       const stages=[];
       try{
        if(interrupt){
         await stall('[data-mode=play]');
         for(let i=0;i<3;i++){
          if(i)click('#studio');
          stages.push({studio:portableTapePlayer.snapshot().state.studio,stroke:pending()});
         }
        }
        await stall('#replayDemo');
        return stages;
       }finally{window.requestAnimationFrame=raf;}
      },interrupt);
      if(interrupt){
       assert.deepEqual(stages.map(s=>s.studio),[false,true,false]);
       assert(stages[0].stroke);
       for(const stage of stages.slice(1))assert.deepEqual(stage.stroke,stages[0].stroke);
      }
      await wait(current+".mode==='stop'",100);
      const stop=await snap();
      console.log('STOP',motion,stop.state.tapePosition,stop.parts.find(p=>p.id==='CAM-010').phase);
      assert.equal(stop.state.tapePosition,1);
      assert(Math.abs(stop.parts.find(p=>p.id==='CAM-010').phase-440*Math.PI/180)<.001);
     }
     await click('#showAll');assert(!(await page.visible('#replayDemo')));
    },{reducedMotion:motion});
    }
  }

  async function viewLinks(url) {
    await check(url,async({go,ready,snap,wait,click,input,select,ev,shot,sleep,page,call,url})=>{
     await go();
     await ev("Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true})");
     const compare=async(name)=>{
      await wait();const s=await snap({appearance:true}), id=s.state.selectedId?'partShare':'viewShare';
      await click('[data-copy-view='+id+']');
      const fragment=await ev('document.querySelector("#'+id+' textarea").value');
      if(name==='xray') assert(await page.visible('#viewShare textarea'));
      assert(fragment.startsWith('#view=')); assert(!fragment.includes('file:'));
      await page.goto('about:blank',{until:'load'});await page.goto(url+fragment,{until:'load'});
      await wait(ready+" && portableTapePlayer.snapshot().state.paused",180);
      const r=await snap({appearance:true});
      assert.equal(r.state.audioEnabled,false);
      for(const k of ['view','projection','cassetteVariant','exterior','shellOpacity','selectedId','contextKey','tapeSide','driveClose','boardsFitted','isolate'])
       assert.equal(!!r.state[k]?r.state[k]:null,!!s.state[k]?s.state[k]:null,k);
      const cam=r.appearanceInvariant.camera;
      for(const k of ['position','up','zoom','target','quaternion','projectionMatrix']){
       const a=[s.appearanceInvariant.camera[k]].flat(),b=[cam[k]].flat();
       const error=Math.min(...(k==='quaternion'?[1,-1]:[1]).map(sign=>Math.max(...a.map((v,i)=>Math.abs(v-sign*b[i])))));
       if(error>1e-6)console.log('diff',name,k,error,a,b);assert(error<1e-6);
      }
      assert.deepEqual(r.lettering,s.lettering);
      const visible=x=>x.parts.filter(p=>p.visible).map(p=>p.id);
      assert.deepEqual(visible(s),visible(r));
      await page.focus('#canvas');await page.key('ArrowRight');await sleep(200);
      const after=(await snap({appearance:true})).appearanceInvariant.camera;
      assert.deepEqual(cam.up,after.up);assert.notDeepEqual(cam.position,after.position);
      console.log('ok',name,visible(r).length,cam.up);
     };
     await click('[data-drawer=explore]'); await input('shellOpacity',32);await select('#exteriorVersion','early');
     await select('#cassetteVariant','original');await compare('xray');
     await call(()=>location.hash='#part=EXT-030&exterior=intermediate');
     await wait("portableTapePlayer.snapshot().state.selectedId==='EXT-030'");
     await select('#projection','orthographic');await click('#zoomIn');await compare('selected');
     await click('#closeDrawer');await click('#reset');await click('#seeTransport');await wait("location.hash.startsWith('#context=transport')");await wait();
     for(const [id,label] of [['tapeSide','path'],['driveClose','head'],['tapeSide','drive'],['transportBoards','boards']]){
      await click('#'+id); if(!await page.visible('#shellOpacity'))await click('[data-drawer=explore]');await compare(label);
     }
     // From the tape side, a plain Transport link shows the drive again: its own parts and words.
     const transport=()=>call(()=>{const s=portableTapePlayer.snapshot().state;return {tapeSide:s.tapeSide,says:document.getElementById('contextStatus').textContent,button:document.getElementById('tapeSide').textContent};});
     await click('#transportBoards');await click('#tapeSide');
     assert.match((await transport()).says,/^Tape path/);
     await call(()=>location.hash='#context=transport&part=MEC-011');await wait('!portableTapePlayer.snapshot().state.tapeSide');await wait();
     const plain=await transport();assert.match(plain.says,/^Transport · /);assert.equal(plain.button,'Tape path');
     await call(()=>location.hash='#context=service%3ASVC-0001');
     await wait("portableTapePlayer.snapshot().state.contextKey==='service:SVC-0001'");
     if(!await page.visible('#shellOpacity'))await click('[data-drawer=explore]');
     await compare('service group');
    });
  }

  async function displayCycle(url) {
    await check(url,async({go,ready,snap,wait,click,input,select,ev,shot,sleep,page,call})=>{
     await go();
     await page.press('[data-drawer=explore]');
     await page.focus('#shellOpacity');await page.key('Home');
     await wait(ready+" && portableTapePlayer.snapshot().loaded.includes('electronics')");
     assert.equal((await snap()).state.shellOpacity,0);
     await page.key('End');await wait();
     const appearance=async()=>(await snap({appearance:true})).appearanceInvariant;
     const base=await appearance();
     for(const version of ['early','intermediate','later']){
      await select('#exteriorVersion',version);
      const lettering=(await snap()).lettering;
      for(const opacity of [0,25,100]){
       await input('shellOpacity',opacity);
       const view=await snap({appearance:true});
       const hidden=view.appearanceInvariant.assignments.filter(m=>/^SCR-[FRT]0[1-3]$|^EXT-030$/.test(m.id));
       assert(hidden.length && (opacity ? hidden.some(m=>m.visible) : hidden.every(m=>!m.visible)));
       if(opacity)assert.deepEqual(view.lettering,lettering);
       else assert(view.lettering.every(t=>t.endsWith('hidden')));
      }
     }
     for(let i=0;i<2;i++){
      await input('shellOpacity',42);await click('#studio');
      await click('[data-drawer=parts]');await click('#evidenceView');await select('#evidenceFilter','mixed');
      await input('shellOpacity',100);await click('#studio');await click('#closeDrawer');await wait();
      const restored=await appearance();
      for(const k of ['assignments','materials','lights','environment','renderer'])assert.deepEqual(restored[k],base[k],k+' drifted');
     }
     await page.press('[data-mode=play]');await wait("portableTapePlayer.snapshot().audio.state==='playing'");
     const start=await snap();
     await input('shellOpacity',42);await click('#studio');await click('[data-drawer=parts]');await click('#evidenceView');
     await select('#evidenceFilter','fail');await input('search','EXT-030');await call(id=>[...document.querySelectorAll('#results button')].find(b=>b.textContent.startsWith(id+' ')).click(),'EXT-030');
     await select('#exteriorVersion','early');await select('#cassetteVariant','original');
     const during=await snap({appearance:true});
     assert(during.state.selectedId==='EXT-030' && during.state.evidence && during.state.studio && during.state.shellOpacity===42);
     assert(during.audio.music.playing && during.state.tapePosition>=start.state.tapePosition);
     await click('#studio');await click('#clearEvidence');await input('shellOpacity',0);
     const lit=await appearance();
     const active=lit.assignments.filter(x=>x.id==='EXT-061'&&x.visible).flatMap(x=>x.materials);
     assert(lit.materials.some(m=>active.includes(m.uuid) && m.userData?.operationIndicator && m.emissiveIntensity>0));
     await click('#closeDrawer');await input('shellOpacity',100);
     await wait("portableTapePlayer.snapshot().state.tapePosition>"+start.state.tapePosition);
     assert((await snap()).audio.music.playing);
     // Toggle inside the same task as the key press, even on a very slow GPU.
     const cycle=()=>call(()=>{
      document.querySelector('#eject').click();
      const get=()=>portableTapePlayer.snapshot({appearance:true}).appearanceInvariant.pending.stopCycle;
      const before=get();
      document.getElementById('studio').click();
      const opacity=document.getElementById('shellOpacity');
      opacity.value=55;opacity.dispatchEvent(new Event('input'));
      return [before,get()];
     });
     const [before,after]=await cycle();assert(before);assert.deepEqual(before,after);
     await wait();await click('#door');await wait();
     const [eject,still]=await cycle();assert(eject);assert.deepEqual(eject,still);
     await wait();await click('#reset');await wait();
     const end=await snap();
     assert(!end.state.evidence&&!end.state.studio&&end.state.shellOpacity===100&&end.state.mode==='stop');
    });
  }

  async function evidenceFilters(url) {
    await check(url,async({go,ready,snap,wait,click,input,select,ev,shot,sleep,page,call})=>{
     await go();await page.press('[data-drawer=parts]');await wait(ready+" && portableTapePlayer.snapshot().loaded.includes('electronics')");
     const appearance=async()=>(await snap({appearance:true})).appearanceInvariant;
     const before=await appearance();
     const labels=()=>ev("[...document.querySelector('#evidenceFilter').options].map(o=>o.text)");
     await page.press('#evidenceView');await sleep(500);console.log(await labels());await shot('evidence');
     await select('#evidenceFilter','fail');await sleep(500);await shot('failing');
     const failed=(await snap()).parts.filter(p=>p.visible).map(p=>p.id).sort();
     // The parts of every failing target in the kit's own results, so that correcting the model does not break this check.
     const failing=JSON.parse(readFileSync(new URL('../../view/assessment-results.json',import.meta.url),'utf8')).checks.filter(c=>c.status==='fail'&&c.target&&c.parts?.length);
     assert.deepEqual(failed,[...new Set(failing.flatMap(c=>c.parts))].sort());
     const inspect=async(id,word)=>{
      await ev("document.getElementById('catalog').open=true");
      await input('search',id);await call(id=>[...document.querySelectorAll('#results button')].find(b=>b.textContent.startsWith(id+' ')).click(),id);await sleep(200);
      const text=await ev("document.querySelector('#partEvidence').innerText");console.log(id,text.slice(0,72));
      assert(text.includes(word));
     };
     if(failing.length)await inspect(failing[0].parts[0],failing[0].target+' · fail');
     await select('#evidenceFilter','mixed');await inspect('CAM-010','Mixed');
     await select('#evidenceFilter','unverified');await inspect('JCK-31','Pending implementation');
     await click('#clearEvidence');await inspect('RET-105','No linked dimensions');await inspect('DRV-202','shaft.fr_gears · pass');
     await select('#cassetteVariant','original');console.log(await labels());
     await select('#cassetteVariant','refined');
     await click('#closeInspector');await click('#evidenceView');
     const end=await appearance();assert.deepEqual(end.assignments,before.assignments);console.log('Restored',end.assignments.length);
     await click('#evidenceView');await select('#evidenceFilter','fail');await click('#closeDrawer');assert(!(await snap()).state.evidence);
    });
  }

  async function studio(url) {
    await check(url,async({go,ready,snap,wait,click,input,select,ev,shot,sleep,page,call})=>{
     await go();await click('[data-drawer=explore]');await input('shellOpacity',99);await input('shellOpacity',100);await wait();
     const sample=async()=>{
      const clip=await ev("(()=>{const r=document.getElementById('canvas').getBoundingClientRect();return {x:Math.floor(r.x+2),y:Math.floor(r.y+r.height*.5),width:1,height:1}})()");
      const bytes=await page.screenshot(null,{clip});const chunks=[];
      for(let pos=8;pos<bytes.length;){
       const n=bytes.readUInt32BE(pos);
       if(bytes.toString('ascii',pos+4,pos+8)==='IDAT')chunks.push(bytes.subarray(pos+8,pos+8+n));
       pos+=n+12;
      }
      return inflateSync(Buffer.concat(chunks)).subarray(1,4).toString('hex');
     };
     const frame=async intensity=>{
      await wait();await sleep(180);const a=(await snap({appearance:true})).appearanceInvariant;
      console.log('Frame',a.environment.intensity,await sample());
      assert(Math.abs(a.environment.intensity-intensity)<1e-7);
      return a;
     };
     const before=await frame(.8);assert.equal(await sample(),'e9e7df');
     await click('#studio');const active=await frame(.8*1.12);const warm=await sample();await shot('studio');
     for(const key of ['renderer','lights','assignments','materials'])assert.deepEqual(active[key],before[key]);
     await click('#theme-toggle');await frame(.896);assert.equal(await sample(),warm);
     await click('#studio');await frame(.8);assert.equal(await sample(),'202c36');
     await click('#theme-toggle');await click('#studio');
     for (const view of ['service','catalog','exploded']){await click('[data-view='+view+']');await frame(.8);assert.equal(await sample(),'34424d')}
     await click('[data-view=assembled]');await click('#seeTransport');await frame(.49*1.12);
     await click('#studio');await frame(.49);await click('#studio');await click('#tapeSide');await frame(.896);
     await click('#showAll');await click('#takeApart');await wait('!!portableTapePlayer.snapshot().bench');await wait();await sleep(250);
     console.log('Bench',await sample());assert.equal(await sample(),'34424d');
     await click('#benchExit');await frame(.896);await click('#reset');await frame(.8);
     const box=()=>ev("(()=>{const b=id=>document.getElementById(id).getBoundingClientRect(),s=b('exteriorVersion'),a=b('actionsButton');return [s.width,a.left-s.right,s.left,s.right,s.bottom,a.top]})()");
     console.log('Desktop',await box());assert((await box())[1]>=9);
     await page.viewport(390,844);await page.send('Emulation.setTouchEmulationEnabled',{enabled:true});await sleep(450);
     await click('#moreControls');await sleep(250);const b=await box();console.log('Narrow',b);assert(b[2]>0&&b[3]<390&&b[4]<b[5]);await shot('studio-mobile');
    });
  }

  async function headAndSockets(url) {
    for (const scheme of ["light", "dark"]) {
      await check(url, async ({go, ready, page, snap, wait, click, input, shot, call}) => {
        const state = "portableTapePlayer.snapshot().state";
        await go("#demo=tape-path", ready + " && " + state + ".demo==='tape-path'");
        const bounds = () => call(() => {
          const {left, right, top, bottom} = document.getElementById("canvas").getBoundingClientRect();
          return {left, right, top, bottom};
        });
        async function inFrame(position, label) {
          const {x, y} = await toScreen(page, position);
          const box = await bounds();
          assert(x > box.left && x < box.right && y > box.top && y < box.bottom, label + " out of frame");
        }
        const closed = await snap();
        assert(closed.state.paused && closed.state.tapeSide && closed.state.driveClose);
        const part = (s, id) => s.parts.find(p => p.id === id);
        for (const id of ["BAY-060", "HDC-001", "MEDIA-002"])
          assert(part(closed, id).visible, id + " absent from the head close-up");
        // Centre of the BAY-060 head housing in world mm at STOP.
        const head = [27.73, -7.40, 5.90];
        await inFrame(head, "head at rest");
        await page.press("#replayDemo");
        await wait(state + ".mode==='play' && " + state + ".tapePosition>0");
        const running = await snap();
        const shift = id => part(running,id).position.map((v,i) => v-part(closed,id).position[i]);
        const travel = shift("BAY-060");
        assert(travel[0] < -2 && shift("HDC-001").every((v,i) => Math.abs(v-travel[i]) < 1e-5),
          "the head and carriage must advance together");
        await inFrame(head.map((v,i) => v + travel[i]), "head in play");
        await shot("head-playing-" + scheme);
        await click("#eject");
        await wait(state + ".mode==='stop'");
        await click("#showAll");
        await wait();
        await click("[data-drawer=explore]");
        await click("[data-angle=top]");
        await wait();
        await inFrame([4.60,66.90,6.05], "socket A");
        await inFrame([16.60,66.90,5.91], "socket B");
        await inFrame([18.60,67.19,-9.20], "operation lamp");
        const ids = ["JCK-01", "JCK-11", "JCK-12"];
        let reference;
        for (const mode of ["stop", "play"]) {
          if (mode === "play") {
            await page.press("[data-mode=play]");
            await wait(state + ".mode==='play' && " + state + ".tapePosition>" + (await snap()).state.tapePosition);
          }
          for (const opacity of [100, 50, 0]) {
            await input("shellOpacity", opacity);
            await call(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
            const s = await snap({appearance:true});
            assert.equal(s.state.mode, mode);
            assert.equal(s.state.shellOpacity, opacity);
            assert.equal(s.state.view, "assembled");
            assert(!s.state.contextKey);
            for (const id of [...ids, "EXT-061"]) assert(part(s,id).visible, id + " hidden");
            const {assignments, materials} = s.appearanceInvariant;
            const active = id => assignments.filter(a => a.id === id && a.visible).flatMap(a => a.materials);
            const sockets = ids.map(id => active(id).map(uuid => materials.find(m => m.uuid === uuid)));
            assert(sockets.every(group => group.length && group.every(Boolean)));
            reference ??= sockets;
            assert.deepEqual(sockets, reference, "shell fade changed a socket material");
            const lamp = materials.find(m => active("EXT-061").includes(m.uuid) && m.userData?.operationIndicator);
            assert(lamp && (lamp.emissiveIntensity > 0) === (mode === "play"), "operation lamp disagrees with power");
            if (scheme === "light") await shot("sockets-" + mode + "-" + opacity);
          }
        }
      }, {scheme});
    }
  }

  async function rearScrew(url) {
    await check(url,async({go,ready,snap,wait,click,input,select,ev,shot,sleep,page,call})=>{
     await go();
     for(const open of [false,true]){
      if(open)await click('#batteryDoor');
      await wait();
      const save=(await snap()).state;
      await click('#takeApart');await wait("portableTapePlayer.snapshot().bench?.step==='trim'");
      const bench=async()=>(await snap()).bench;
      for(let i=0;i<4;i++)await input('benchTravel',1000);
      assert.equal((await bench()).step,'cabinet');
      await page.press('#benchList [data-key=SCR-R02]');await wait();
      assert.equal((await bench()).selected,'SCR-R02');await shot('rear-'+open);
      await input('benchTravel',500);await sleep(180);await shot('rear-driver-'+open);
      await input('benchTravel',1000);
      assert((await bench()).completed.includes('SCR-R02'));
      await click('#benchUndo');
      // A screw advances at most 80 ms per frame. Give each observed
      // movement its own deadline, and fail on a stuck or reversed tool.
      let undo=await bench();
      const started=Date.now();
      while(undo.playing){
       assert.equal(undo.selected,'SCR-R02');
       assert(Date.now()-started<480000,'rear screw undo exceeded eight minutes');
       await wait('((b)=>!b.playing || b.progress!=='+undo.progress+')(portableTapePlayer.snapshot().bench)',60);
       const moved=await bench();
       assert(moved.progress<undo.progress,'rear screw did not move back');
       undo=moved;
      }
      assert.equal(undo.progress,0);
      assert(!undo.completed.includes('SCR-R02'));
      await input('benchTravel',1000);await input('benchTravel',1000);
      const parts=async()=>Object.fromEntries((await snap()).parts.map(p=>[p.id,p]));
      const prior=await parts();
      await input('benchTravel',620);await wait();
      const current=await parts();
      const delta=id=>current[id].position.map((n,i)=>n-prior[id].position[i]);
      const cabinet=delta('EXT-010');
      assert(Math.hypot(...cabinet)>1);
      for(const key of ['EXT-040','EXT-041','EXT-042','BCL-010'])assert(delta(key).every((n,i)=>Math.abs(n-cabinet[i])<1e-6),key+' did not travel with cabinet');
      await input('benchTravel',1000);assert.equal((await bench()).step,'stop-arm');
      await click('#benchTray');await click('#benchRestore');await click('#benchExit');await wait();
      const restored=(await snap()).state;
      for(const key of ['batteryOpen','cells','door','media'])assert.equal(restored[key],save[key]);
     }
    });
  }

  async function readout(url) {
    await check(url,async({go,ready,snap,wait,click,input,select,ev,shot,sleep,page})=>{
     const values=()=>ev("Object.fromEntries([...document.querySelectorAll('[data-reading]')].map(x=>[x.dataset.reading,x.textContent]))");
     await go();await click('[data-drawer=explore]');await click('#readout');
     console.log('rest',await values());assert.equal((await values()).clock,'00:00 / 18:57');
     await click('[data-mode=play]');await wait("parseFloat(document.querySelector('[data-reading=motor]').textContent)>2100");const running=await values();console.log('play',running);
     assert.equal(running.mode,'PLAY');assert.equal(running.switch,'Closed');assert(parseFloat(running.motor)>2100);assert(parseFloat(running.supply)>0);
     await shot('meter');await click('#pause');await wait(); const stopped=await values(), frames=(await snap()).renderedFrames;
     await sleep(900);assert.deepEqual(await values(),stopped);assert.equal((await snap()).renderedFrames,frames);
     await click('#pause');
     await click('#reset');assert(!(await page.visible('#modelValues')));
    });
  }

  async function localAudio(url) {
    function instrument(){
     const element=window.Audio,make=URL.createObjectURL,drop=URL.revokeObjectURL;
     window.files=new Set();window.sounds=[];
     URL.createObjectURL=function(f){const url=make.call(this,f);if(f instanceof File) files.add(url);return url};
     URL.revokeObjectURL=function(url){ files.delete(url);return drop.call(this,url)};
     window.Audio=class extends element {constructor(...args){super(...args);sounds.push(this)}};
     const orig=AudioContext.prototype.createAnalyser;
     AudioContext.prototype.createAnalyser=function(){return window.outMeter=orig.call(this)};
     window.peak=()=>{outMeter.smoothingTimeConstant=0;const a=new Float32Array(outMeter.frequencyBinCount);outMeter.getFloatFrequencyData(a);return a.indexOf(Math.max(...a))*outMeter.context.sampleRate/outMeter.fftSize};
    }
    function put(tracks){
     for(const [hz,duration] of tracks){
      const rate=16000, n=duration*rate, a=new ArrayBuffer(44+n*2), d=new DataView(a);
      const u=(i,x)=>d.setUint32(i,x,true),v=(i,x)=>d.setUint16(i,x,true),str=(i,x)=>[...x].forEach((c,j)=>d.setUint8(i+j,c.charCodeAt(0)));
      str(0,'RIFF');u(4,n*2+36);str(8,'WAVEfmt ');u(16,16);v(20,1);v(22,1);u(24,rate);u(28,rate*2);v(32,2);v(34,16);str(36,'data');u(40,n*2);
      for(let i=0;i<n;i++)d.setInt16(44+i*2,Math.round(12000*Math.sin(2*Math.PI*hz*i/rate)),true);
      const dt=new DataTransfer();dt.items.add(new File([hz?a:'invalid'],'PRIVATE-<file>-'+hz+'.wav',{type:'audio/wav'}));
      document.querySelector('#canvas').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));
     }
    }
    await check(url,async({go,ready,snap,wait,click,input,select,ev,shot,sleep,page,call})=>{
     await go(); await page.press('[data-drawer=explore]');
     const load=(...tones)=>call(put,tones);
     const name=hz=>wait("document.querySelector('#localName').textContent.endsWith('-"+hz+".wav')",40);
     const peak=async (hz,rate=1)=>{
      // Software WebGL may still be drawing the key stroke when audio
      // starts. Wait for the decoder, drive and analyser in the same page.
      // Only measure the frequency once the output is established.
      const q=await call(async (audible,media,rate)=>{
       const start=performance.now();
       let since=null;
       for(;;){
        const active=sounds.filter(a=>!a.paused);
        const state=portableTapePlayer.snapshot().audio;
        const now=performance.now();
        const ready=media ? active.length===1 && !active[0].seeking && active[0].readyState>=2 &&
          Math.abs(active[0].playbackRate-rate)<.02 : !active.length;
        if(!ready || (audible ? state.level<=.0001 : state.level>=.0001))since=null;
        else since??=now;
        const stable=since!==null && now-since>=150 && now-start>=900;
        if(stable || now-start>30000)
         return {hz:peak(),urls:files.size,playing:active.length,state,stable};
        await new Promise(resolve=>setTimeout(resolve,75));
       }
      },!!hz,!!hz && hz!==220,rate);
      console.log(q.hz,q.urls,q.playing,q.state.source,q.state.state,q.state.level,q.state.music.time);
      assert(q.stable,'audio did not settle for '+hz+' Hz');
      assert.equal(q.urls,1);assert.equal(q.playing,hz&&hz!==220?1:0);
      if(hz){assert(Math.abs(q.hz-hz)<35 || (hz===220 && Math.abs(q.hz-330)<30),'expected '+hz+' Hz, measured '+q.hz);assert(q.state.level>.0001)}else assert(q.state.level<.0001);
     };
     // Keep the long recordings on tape throughout slow rendering and seeks.
     await load([510,300]);await name(510);assert.equal((await snap()).state.mode,'stop');
     await page.press('[data-mode=play]');await peak(510);
     await load([940,300]);await name(940);await peak(940);
     await load([440,300],[720,300]);await name(720);await peak(720);
     await load([0,1]);await wait("document.querySelector('#localStatus').textContent.includes('could not')",8);await peak(720);
     await select('#audioSource','music');await wait('portableTapePlayer.snapshot().audio.music.playing',30);
     await select('#audioSource','tone');await peak(220);await select('#audioSource','local');await peak(720);
     await select('#speed','0.5');await peak(360,.5);
     await input('tapePosition',.02);await peak(360,.5);
     await click('#pause');await peak(0);await click('#pause');
     // Shorter than the 22.7 s cue, long enough to sample after rewinding.
     await load([370,16]);await name(370);await peak(0);
     await input('tapePosition',0);await peak(185,.5);
     await click('[data-copy-view=viewShare]');
     assert(!await ev("document.querySelector('#viewShare textarea').value.includes('PRIVATE') || JSON.stringify(localStorage).includes('PRIVATE')"));
     await click('#reset');assert.equal((await snap()).state.audioSource,'local');await peak(0);
     await ev("window.dispatchEvent(new PageTransitionEvent('pagehide'))");assert.equal(await ev('files.size'),0);
     await page.reload({until:'load'});await wait();assert(!await ev("!!document.querySelector('#audioSource [value=local]')"));
    },{init:[instrument]});
  }

  async function delayedViews(url) {
    for(const link of ['view','demo','bench']) {
     let pending;
     await check(url,async({go,ready,snap,wait,click,input,select,ev,shot,sleep,page,call})=>{

      await go();
      await input('shellOpacity',30);
      await click('[data-copy-view=viewShare]');
      const fragment=await ev("document.querySelector('#viewShare textarea').value");
      if(link==='bench')await click('#takeApart');
      else await call(x=>location.hash=x,link==='demo'?'#demo=tape-path':fragment);
      for(let i=0;i<200&&!pending;i++)await sleep(50);
      await sleep(100);
      assert(pending);
      await click('#reset');
      await pending.continue();
      await wait(ready+" && portableTapePlayer.snapshot().loaded.includes('electronics')");
      const s=await snap({appearance:true});
      assert(!s.bench && !s.state.demo && s.state.view==='assembled' && !s.state.paused && s.state.shellOpacity===100);
      assert(!s.state.contextKey && !s.state.selectedId);
      console.log(link,'cancelled');
     },{before:page=>page.route('geometry/mechanism.js',r=>{pending=r})});
    }
  }

  async function quickVisit(url) {
    const page=await open(url+'#demo=tape-path');
    await page.waitFor("portableTapePlayer.snapshot().state.demo==='tape-path'");
    const read=()=>page.evaluate("portableTapePlayer.snapshot().state");
    assert((await read()).paused);
    await page.press('#replayDemo');
    await page.waitFor('portableTapePlayer.snapshot().state.tapePosition>0');
    await page.press('#eject');
    await page.waitFor("portableTapePlayer.snapshot().state.mode==='stop'");
    await page.press('#showAll');
    await page.click('#reset');
    await page.waitFor("JSON.parse(document.getElementById('stage').dataset.test).settled");
    const state=await read();
    assert(!state.demo && !state.contextKey && state.view==='assembled' && state.tapePosition===0);
    assert.deepEqual(page.log.errors,[]);
    await page.done();
  }
  return {quickVisit, demonstrations, viewLinks, displayCycle, evidenceFilters, studio, rearScrew, headAndSockets, readout, localAudio, delayedViews};
}
