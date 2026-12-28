import {servicePlan,serviceSession,serviceMotion} from './service-session.mjs';
import {serviceMounts} from './service-mounts.mjs';
import {serviceView} from './service-view.mjs';

function operationIcon(kind) {
  const paths={
    screw:'M10 1.8a8.2 8.2 0 1 0 .01 0M10 5.5v9M5.5 10h9',
    solder:'M3 17l3-5 2 2-5 3m4-6 8-8 2 2-8 8M12 16h5',
    lift:'M3 12v5h14v-5M10 13V2m-5 5 5-5 5 5',
    clip:'M17 6a8 8 0 1 0 0 8l-3-1a5 5 0 1 1 0-6Z',
    done:'m3 10 5 5L17 5', locked:'M5 9h10v8H5zM7 9V6a3 3 0 1 1 6 0v3',
    slot:'M10 1.8a8.2 8.2 0 1 0 .01 0M5.5 10h9',
    hex:'m10 2 7 4v8l-7 4-7-4V6ZM10 7a3 3 0 1 0 .01 0'
  };
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  for (const [k,v] of Object.entries({viewBox:'0 0 20 20',width:'18',height:'18',fill:'none',
    stroke:'currentColor','stroke-width':'1.55','stroke-linejoin':'round','stroke-linecap':'round','aria-hidden':'true'})) svg.setAttribute(k,v);
  path.setAttribute('d',paths[kind]);svg.append(path);return svg;
}
const text=(tag,str,cn='')=>{
  const el=document.createElement(tag); el.className=cn;el.textContent=str;return el;
};

export function createServiceBench(env) {
  const {$,state,stage,views,parts,packages,cam,reset,invalidate}=env;
  let plan,session,view,selected,progress=0,playback,save,loading=null,tray=false,examining;
  // The direction belongs to the operation, even when the clock is paused.
  let reversing=false;
  const takeLabel=$('takeApart').lastChild;
  const active=()=>state.benchActive && view;
  const list=$('benchList'), go=$('benchGo'), slider=$('benchTravel');
  const runnable=()=>Boolean(selected && session.allowed(selected));
  const notify=message=>{ $('benchLive').textContent=message; };
  const titleFor=item=>item.kind==='lift'?'Lift off '+item.title.toLowerCase():item.title;

  function updateTravel() {
    if(!selected)return;
    slider.value=Math.round(progress*1000);
    const motion=serviceMotion(selected,progress);
    const pct=Math.round(progress*100)+'%';
    const read=selected.kind==='screw'&&!selected.slide?motion.turns.toFixed(1)+' / '+selected.spec.turns.toFixed(1)+' turns':
      selected.kind==='solder'&&reversing?(progress>.70?'Seat lead':progress>.48?'Feed solder':progress>.18?'Reflow':'Cool'):
      selected.kind==='solder'?progress===0?'Ready':progress<.18?'Approach':progress<.48?'Heat':progress<.7?'Wick':progress<.92?'Release':'Clear':
      motion.park>0&&motion.park<1?(reversing===(selected.key==='lift:dc')?'Return leads':'Move leads aside'):
      motion.travel.toFixed(1)+' mm';
    $('benchReadout').textContent=read;
    slider.setAttribute('aria-valuetext',read+' · '+pct);
    if (!tray) {
      const count=session.history.length;
      $('benchProgress').value=(count+progress)/plan.byKey.size;
      $('benchCaption').textContent=playback||progress>0?
        (reversing?selected.reverse:selected.verb)+' · '+selected.title+' · '+pct:
        view.close?selected.detail:'Power disconnected · Cassette out';
    }
  }
  function render() {
    if (!active())return;
    const step=session.current(), history=session.history;
    const finished=!step, moving=!!playback;
    const rows=tray?[...history].reverse():step?.items??[];
    const current=tray?examining:selected;
    const obscured=progress>0 || moving;
    // Disabling or hiding the focused control can move focus to the page.
    const focused=document.activeElement;
    const refocus=list.contains(focused)||$('benchPins').contains(focused);
    $('benchProgress').value=finished?1:history.length/plan.byKey.size;
    $('benchStep').textContent=tray?'Removed parts':finished?'Teardown complete':'Step '+(step.index+1)+' of '+plan.jobs.length;
    $('benchTray').setAttribute('aria-expanded',String(tray));
    $('benchTray').disabled=obscured || !history.length;
    $('trayCount').textContent=history.length;
    $('benchTitle').textContent=tray?'Parts tray':step?.title??'Bare chassis';
    $('benchHint').textContent=tray?'Select a part to inspect it. Go back to work to undo the last step.':
      step?.hint??'Only the chassis and fixed posts remain. Inspect the tray, reverse each step or reassemble the player.';
    $('benchNote').textContent=selected?.optional?'Optional adjustment. It can stay with the assembly.':
      view.close&&selected?.kind!=='lift'?'Drag the part to the right or use the slider.':'Use the slider for manual control.';
    $('benchAction').hidden=tray;
    $('trayAction').hidden=!tray;
    $('benchAngles').hidden=tray||finished;
    $('benchCaption').hidden=finished&&!tray;
    $('benchFocus').setAttribute('aria-pressed',String(view.close));
    $('benchOverview').setAttribute('aria-pressed',String(!view.close));
    $('benchUndo').disabled=moving || (!history.length && !progress);
    $('benchUndo').title=progress?'Reverse current operation':history.length?'Refit '+history.at(-1).title:'No parts removed';
    $('benchUndo').textContent=progress>0&&!moving?'Reverse':'Undo';
    slider.hidden=finished;
    slider.disabled=tray||!runnable();
    $('benchNote').hidden=finished;
    $('benchReadout').hidden=finished;
    $('benchTool').textContent=reversing&&selected?.kind==='solder'?'Iron & solder':selected?.tool??'All assemblies removed';
    go.disabled=!finished&&!runnable();
    go.textContent=finished?'Reassemble all':moving?'Pause':progress?'Continue':selected.verb;
    list.replaceChildren();
    let activeButton;
    for(const item of rows) {
      const done=session.done.has(item.key), allowed=session.allowed(item);
      const button=document.createElement('button');
      button.type='button';
      button.dataset.key=item.key;
      button.disabled=!tray&&(!allowed||obscured);
      button.setAttribute('aria-pressed',String(current===item));
      if (done&&!tray)button.className='op-done';
      const name=text('span','');
      name.append(text('strong',tray?item.title:titleFor(item)),text('small',
        !done&&!allowed&&!tray?(item.kind==='lift'?'Release the remaining connections':'Remove the nut first'):item.detail));
      const icon=text('span','','op-icon');
      icon.append(operationIcon(done&&!tray?'done':!allowed&&!tray?'locked':item.spec?.drive==='slot'?'slot':item.spec?.drive==='hex'?'hex':item.kind));
      button.append(text('span',tray?history.indexOf(item)+1:item.number,'op-num'),name,icon);
      button.onclick=()=>tray?showPart(item):select(item,true);
      list.append(button);
      if(item===current)activeButton=button;
    }
    if(refocus)(activeButton && !activeButton.disabled ? activeButton : go).focus({preventScroll:true});
    else if(!tray && (focused?.disabled || (finished && $('benchAngles').contains(focused))))go.focus({preventScroll:true});
    if(activeButton) {
      const top=activeButton.getBoundingClientRect().top-list.getBoundingClientRect().top+list.scrollTop;
      if(top<list.scrollTop || top+activeButton.offsetHeight>list.scrollTop+list.clientHeight)
        list.scrollTop=Math.max(0,top-(list.clientHeight-activeButton.offsetHeight)/2);
    }
    if(tray) $('benchCaption').textContent=examining.title+' · '+examining.detail;
    else if(!finished)updateTravel();
    view.setPins(selected);
    invalidate();
  }
  function select(item,focus=false) {
    if(!active()||tray||playback||progress||!session.allowed(item))return;
    selected=item;
    if(focus)view.detail(item);
    render();
  }
  function showPart(item) {
    if(!item)return;
    tray=true;examining=item;
    view.inspect(item);
    render();
  }
  function returnFromTray() {
    tray=false; examining=null;
    view.inspect(null); view.overview();
    render();
    go.focus({preventScroll:true});
  }
  function restore() {
    if(!active()||grab)return;
    session.reset();
    progress=0;playback=null;reversing=false;
    view.updateRemoved();
    selected=session.next();
    returnFromTray();
    notify('All parts reassembled.');
  }
  function finish(back) {
    playback=null;
    reversing=false;
    progress=0;
    const previous=selected;
    if(!back)session.complete(selected);
    view.updateRemoved();
    selected=back?previous:session.next();
    notify((back?'Replaced ':'Completed ')+previous.title);
    if(selected?.key==='VOL-060')view.detail(selected);
    else if(!back||!selected)view.overview();
    render();
  }
  function run(back=reversing) {
    if(!active()||tray||grab)return;
    if(playback) {playback=null; render();return;}
    if(back&&!progress) {
      if(!session.history.length)return;
      selected=session.undo();
      view.updateRemoved();
      progress=1;
      view.detail(selected);
    } else if (!selected)return;
    if(!runnable())return;
    if(!progress&&!view.close)view.detail(selected);
    reversing=back;
    playback={waiting:true};
    render();
  }
  function tick(dt) {
    if(!active())return;
    if(playback) {
      if(playback.waiting)playback.waiting=cam.moving;
      else {
        const change=Math.min(.08,dt)/selected.duration;
        progress=Math.min(1,Math.max(0,progress+(reversing?-change:change)));
        if(reversing?progress===0:progress===1)finish(reversing);
        else updateTravel();
      }
    }
    view.pose(selected,progress,reversing);
  }
  function pick(id) {
    if(!active()||tray||playback||progress)return;
    const step=session.current();
    if(!step)return;
    const item=step.items.find(x=>session.allowed(x)&&(x.ids.includes(id)||x.joint?.wire===id));
    if(item) {
      if(selected===item&&view.close)run();else select(item,true);
    } else if(id && step.lift?.ids.includes(id)) {
      $('benchCaption').textContent='Still attached · Release the marked parts first';
    }
  }
  function project() {
    if(active())view.project(selected,tray||!!playback||progress>0);
  }
  function visible(show) {
    if(show) document.body.dataset.bench='active';
    else { delete document.body.dataset.bench; slider.disabled=true; }
    for(const id of ['bench','benchBrand','benchExit','benchAngles','benchCaption'])$(id).hidden=!show;
    takeLabel.textContent=show?'Take apart':session?.history.length||progress?'Resume teardown':'Take apart';
    $('canvas').setAttribute('aria-label',show?'Service bench. Drag to rotate, Shift-drag to pan. Home fits the view. Space runs or pauses the selected tool.':playerLabel);
  }
  function finishLoading() {
    loading=null;
    $('takeApart').disabled=!!state.graphicsUnavailable;
    if(!state.benchActive)takeLabel.textContent=session?.history.length||progress?'Resume teardown':'Take apart';
  }
  async function enter() {
    if(state.graphicsUnavailable||loading||state.benchActive)return;
    // A link can cancel this entry while the shared geometry is loading.
    const request=loading=Symbol();
    $('takeApart').disabled=true;
    takeLabel.textContent='Preparing…';
    try {
      await packages.ensureAll();
      if(state.graphicsUnavailable||loading!==request)return;
      if(!plan) {
        const installed=[...parts,...serviceMounts(parts,stage,packages)];
        plan=servicePlan(installed);
        session=serviceSession(plan);
        view=serviceView({...env,parts:installed,session,plan,select});
        selected=session.next();
      }
      save=Object.fromEntries(['cells','media','door','batteryOpen','accessories','headphones','adapter',
        'tapePosition','speed','volumeLeft','volumeRight','tone','toneTouched','projection','audioEnabled','audioSource'].map(k=>[k,state[k]]));
      views.setDrawer('');
      reset(true);
      Object.assign(state,{benchActive:true,cells:false,media:'removed',driveSpeed:0,mode:'stop',paused:true});
      views.setUIMode('bench');
      env.prepareBench();
      visible(true);
      stage.syncBackdrop?.();
      view.updateRemoved();
      if(progress)view.detail(selected); else view.overview();
      render();
      $('benchGo').focus({preventScroll:true});
    } finally {
      if(loading===request)finishLoading();
    }
  }
  function leave(unavailable=false) {
    if(loading)finishLoading();
    if(!active())return;
    playback=null;
    cancelGrab();
    tray=false; examining=null;
    view.leave();
    state.benchActive=false;
    visible(false);
    if(unavailable)return;
    reset(true);
    Object.assign(state,save,{benchActive:false});
    $('speed').value=state.speed;
    $('speedValue').textContent=state.speed.toFixed(2)+'×';
    views.setUIMode('operate');
    cam.preset('assembled');
    $('takeApart').focus({preventScroll:true});
  }

  $('benchGo').onclick=()=>selected?run():restore();
  $('benchUndo').onclick=()=>run(!reversing);
  $('benchTray').onclick=()=>tray?returnFromTray():showPart(session.history.at(-1));
  $('benchReturn').onclick=returnFromTray;
  $('benchRestore').onclick=restore;
  $('benchExit').onclick=()=>leave();
  $('benchOverview').onclick=()=>{view.overview();render();};
  $('benchFocus').onclick=()=>{view.detail(selected);render();};
  // A drag starting on the active target works the tool. Other gestures
  // still reach the existing orbit, pan and zoom handlers unchanged.
  const canvas=$('canvas');
  const playerLabel=canvas.getAttribute('aria-label');
  let grab=null,rangeDone=false;
  function cancelGrab() {
    if(!grab)return;
    const {id,start}=grab;
    grab=null;
    progress=start;
    if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
    canvas.style.cursor=state.panMode?'move':'grab';
    render();
  }
  window.addEventListener('blur',cancelGrab);
  const stop=e=>{e.preventDefault(); e.stopImmediatePropagation();};
  canvas.addEventListener('pointerdown',e=>{
    if(!active()||!view.close||tray||playback||!selected||selected.kind==='lift'||cam.moving||
       e.button!==0||e.shiftKey||e.ctrlKey||e.metaKey||state.panMode||!e.isPrimary||!view.atTool(e,selected,progress))return;
    stop(e);
    canvas.setPointerCapture(e.pointerId);
    grab={id:e.pointerId,x:e.clientX,start:progress,item:selected,moved:false};
    canvas.style.cursor='ew-resize';
  },true);
  canvas.addEventListener('pointermove',e=>{
    if(!grab||e.pointerId!==grab.id)return;
    stop(e);
    const distance=e.clientX-grab.x;
    if(!grab.moved&&Math.abs(distance)<4)return;
    grab.moved=true;
    progress=Math.min(1,Math.max(0,grab.start+distance/Math.min(260,canvas.clientWidth*.36)));
    if(!grab.prepared){grab.prepared=true;render();}
    updateTravel();invalidate();
  },true);
  function release(e) {
    if(!grab||e.pointerId!==grab.id)return;
    if(e.type!=='pointerup'){stop(e);cancelGrab();return;}
    const drag=grab;grab=null;
    if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
    canvas.style.cursor=state.panMode?'move':'grab';
    if(!active()||selected!==drag.item)return;
    stop(e);
    // Undo can be paused at full travel while the camera is still moving.
    if(!drag.moved)run();
    else if(progress===1)finish(false);
    else {if(!progress)reversing=false; render();}
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,release,true);
  slider.addEventListener('pointerdown',()=>{rangeDone=false;});
  slider.addEventListener('keydown',e=>{
    if(!e.repeat)rangeDone=false;
    else if(rangeDone)e.preventDefault();
  });
  slider.oninput=e=>{
    if(e.isTrusted&&rangeDone){slider.value=Math.round(progress*1000);return;}
    if(!active()||tray||grab||!runnable())return;
    const starting=progress===0 || playback;
    playback=null;
    progress=Number(slider.value)/1000;
    if(!progress)reversing=false;
    if(!view.close&&starting)view.detail(selected);
    if(progress===1){rangeDone=true;return finish(false);}
    if(starting||progress===0)render();
    else {updateTravel();invalidate();}
  };
  function key(e) {
    if(!active())return;
    if(e.repeat&&['Enter',' ','Escape','z','Z'].includes(e.key)){e.preventDefault();return;}
    if(e.key==='Escape') {
      if(grab)cancelGrab();
      else if(tray)returnFromTray();
      else if(playback)run();
      else if(view.close){view.overview();render();}
      else leave();
      e.preventDefault();
    } else if((e.metaKey||e.ctrlKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'&&!tray&&!playback) {
      run(true); e.preventDefault();
    } else if(e.code==='Space' && e.target===$('canvas')&&!tray&&!e.ctrlKey&&!e.metaKey&&!e.altKey) {
      run();e.preventDefault();
    }
  }
  return {enter,leave,restore,key,tick,project,pick,
    cancelEntry:()=>{ if (loading && !state.benchActive) finishLoading(); },
    fit:()=>view?.refit(selected),
    get moving(){return !!playback;},
    snapshot:()=>active()?{step:session.current()?.id??null,selected:selected?.key??null,progress,playing:!!playback,
      completed:session.history.map(item=>item.key),tray,operable:session.current()?.items.filter(x=>session.allowed(x)).map(x=>x.key)??[]}:null};
}
