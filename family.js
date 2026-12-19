// Family activities share the game's existing portraits, recordings and quest progress.
export function createAlbum(api){
  const {state,quests,save,art,cast,say,visit,toast}=api;
  const by=id=>document.getElementById(id);
  const dialog=document.createElement('dialog');
  dialog.id='album';dialog.setAttribute('aria-labelledby','storyTitle');document.body.append(dialog);
  let grid,caption,revision=0;
  const el=(tag,host,text,cls)=>{
    const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;host.append(e);return e;
  };
  const image=(host,src,cls)=>{const img=el('img',host,'',cls);img.alt='';img.src=src;return img};
  function button(label,action,pic,cls='',parent=grid){
    const b=el('button',parent,'',cls);b.type='button';
    if(pic instanceof Node)b.append(pic);
    else if(pic?.startsWith('@'))image(b,cast(pic.slice(1)));
    else if(pic?.match(/^[a-z0-9_]+$/))image(b,art(pic));
    else if(pic)el('span',b,pic,'symbol');
    el('span',b,label);b.onclick=action;return b;
  }
  function page(title,text,back=home){
    revision++;dialog.replaceChildren();
    el('h2',dialog,title).id='storyTitle';
    caption=el('p',dialog,text);caption.setAttribute('aria-live','polite');
    grid=el('div',dialog,'','choices');
    if(back)button(back===home?'‹ Family time':'‹ Back',back,null,'back',dialog);
    const close=button('×',()=>dialog.close(),null,'close',dialog);
    close.setAttribute('aria-label','Close');
    if(!dialog.open)dialog.showModal();dialog.scrollTop=0;close.focus({preventScroll:true});
  }
  function delay(fn,t){const v=revision;setTimeout(()=>{if(dialog.open&&v===revision)fn()},t)}
  function go(id,x,y,fn){dialog.close();visit(id,x,y,fn)}
  function win(text,key){
    if(!state().discoveries.includes(key))state().discoveries.push(key);
    save();api.sfx('sparkle');page('A new memory',text);button('More family time',home,'ui_heart','primary');
  }
  function promptQuest(ids,tip){
    page('Let’s get ready',tip);
    const q=quests().find(q=>ids.includes(q.id)&&api.available(q));
    if(q)button(q.t,()=>{dialog.close();api.launch(q)},api.icon(q));
    else button('Choose another story',home,'i_books');
  }
  function home(){
    by('albumButton').classList.remove('newStory');
    const s=state();
    page('Family time',s.short?'Short day · '+progressText():'Choose a little adventure together.',null);
    button('Whyo telescope',()=>go('floor2',44,17,telescope),'🔭');
    button('Kindness ride',ride,'i_bike');
    button('Vincent’s trail',()=>s.discoveries.includes('trail')||s.done.includes('cat')?
      go('floor1',43,31,()=>api.follow()):promptQuest(['cat'],'Feed Vincent to find his hiding place.'),'@vincent');
    button('Recipe book',recipes,'pancakes');
    button('Musical postcard',()=>s.discoveries.includes('music')||s.done.includes('piano')?
      go('floor1',9.5,5.2,compose):promptQuest(['piano'],'Finish a lesson with Giorgio to send four special notes.'),'i_piano');
    button('My gallery',gallery,'sunflower');
    button('Orchard breakfast',harvest,'apple');
    button('Ethan’s lullaby',lullaby,'@ethan');
    button('Kitchen words',wordMenu,'bread');
    button('Plan my day',day,'i_moon');
    if(s.level>=4)button('Family invitations',replay,'@oksana');
  }
  function progressText(){
    const done=state().done;
    return [api.careIds.some(k=>done.includes(k))?'✓ Care':'Care',api.learnIds.some(k=>done.includes(k))?'✓ Learn':'Learn',done.length>=3?'✓ Choice':'Your choice'].join(' · ');
  }
  function day(){
    const s=state();
    page('Plan my day','A short day needs one caring act, one learning activity and any third quest. You can still do more before bed.',null);
    for(const [key,label,pic] of [[false,'Full day','house'],[true,'Short day','i_moon']]){
      button((key===s.short?'✓ ':'')+label,()=>{s.short=key;api.refresh();labels();day()},pic,key===s.short?'correct':'');
    }
    if(s.short){
      el('p',dialog,progressText());
      for(const [title,ids] of [['Care',api.careIds],['Learn',api.learnIds],['Your choice',quests().filter(q=>q.id!=='bed').map(q=>q.id)]]){
        const options=quests().filter(q=>ids.includes(q.id)&&api.available(q));
        if(!options.length)continue;
        const select=el('select',dialog);select.setAttribute('aria-label',title);
        const placeholder=el('option',select,title+'…');placeholder.value='';
        options.forEach(q=>{el('option',select,q.t).value=q.id});
        select.onchange=()=>{if(!select.value)return;s.invitation=select.value;api.refresh();dialog.close();if(!by('settings').classList.contains('on'))api.launch(options.find(q=>q.id===select.value))};
      }
    }
    button('Done',()=>dialog.close(),null,'back',dialog);
  }
  function replay(){
    const s=state(),options=quests().filter(q=>q.id!=='bed'&&api.available(q));
    const fav=options.find(q=>q.id===s.lastFavorite);
    page('A day with family','Pick an invitation or replay a favorite. Your other quests are still here.',null);
    const ordered=options.slice();if(ordered.length)ordered.push(...ordered.splice(0,((s.level-4)*3)%ordered.length));
    for(const q of [...new Set([fav,...ordered.slice(0,3)].filter(Boolean))]){
      button((fav===q?'★ ':'')+q.t,()=>{s.invitation=q.id;api.refresh();dialog.close();api.launch(q)},api.icon(q));
    }
    button('Choose from all quests',()=>{dialog.close();by('qlist').classList.add('on');window.dispatchEvent(new Event('resize'))},'i_books');
  }
  function found(){
    page('Vincent’s secret','A little ball rolled behind the chair. Which toy shall we roll back?');
    button('Yarn',()=>{api.sfx('purr');win('Vincent purrs and bats the yarn back to you.','yarn')},'🧶');
    button('Jingle ball',()=>{api.sfx('bell');win('Vincent caught it with both paws!','jingle')},'🔔');
  }
  const cookbook={
    pancakes:['Pancakes','mama','q_pancakes','Mix the batter, pour a circle and flip when bubbles appear.'],
    varenyky:['Varenyky','mama','q_varenyky','Roll out the dough, add a little filling and pinch the edges together.'],
    baklava:['Baklava','luli','q3_bak','Layer thin pastry with nuts, bake together and finish with syrup.']
  };
  function recipes(){
    const s=state();page('Family recipe book','Cook together to collect a page. Tap a finished dish to hear its name again.');
    Object.entries(cookbook).forEach(([k,[name,who,voice,step]],i)=>{
      const open=s.recipes.includes(k),pic=k==='baklava'?'l3_baklava':k;
      button(open?name:'Level '+(i+1)+' · '+name,()=>{
        if(!open)return promptQuest(s.level===i+1?[i===2?'bak':'cook']:[],name+' is a Level '+(i+1)+' family recipe.');
        page(name,step,recipes);dialog.insertBefore(image(dialog,cast(who),'portrait'),caption);
        button('Hear it again',()=>say(voice),pic);say(voice);
      },pic,open?'correct':'');
    });
  }
  function compose(){
    api.ac();api.pnLoad();const notes=[];
    page('Four notes for home','Play four keys. Your family will echo them at bedtime.');
    const keys=[[60,'C'],[62,'D'],[64,'E'],[65,'F'],[67,'G'],[69,'A'],[71,'B']];
    grid.style.gridTemplateColumns='repeat(7,1fr)';
    for(const [n,label] of keys){
      const b=button(label,()=>{
        api.pnPlay(n);notes.push(n);caption.textContent=notes.map(m=>keys.find(k=>k[0]===m)[1]).join('  •  ');
        if(notes.length===4){
          state().songs=notes;save();page('Postcard sent','Your four notes are ready for bedtime.');
          button('Listen',()=>echo(notes),'i_music');button('Try again',compose,'i_piano');
        }
      });b.style.borderBottom='10px solid hsl('+((n-60)*27)+' 75% 68%)';b.style.height='110px';
    }
  }
  function echo(notes){notes.forEach((n,i)=>setTimeout(()=>api.pnPlay(n,.55,.6),i*420))}
  function gallery(){
    const s=state();
    if(!s.pictures.length)return promptQuest(['paint','paint3'],'Finish a picture to fill the blue frame in the studio.');
    page('My gallery','Choose one painting for the blue frame.');
    for(const id of s.pictures){
      const canvas=api.pictureCanvas(id);
      button(id==='grandma'?'With Grandma':api.paintNames[id],()=>{
        s.frame=id;save();api.hangPicture();go('floor1',24,29,()=>api.notice('I painted that!'));
      },canvas,s.frame===id?'correct':'');
    }
    button('Original drawing',()=>{delete s.frame;save();api.hangPicture();dialog.close()},'🖼️');
  }
  function harvest(){
    if(!state().harvest&&!state().done.includes('plant'))return promptQuest(['plant'],'Plant fruit trees with Grandpa Andrii in Level 3. They will wait for you.');
    go('backyard',14,29,()=>{
      let n=0;page('From orchard to breakfast','Pick three apples. Count as you go!');
      for(let i=0;i<3;i++){
        const fruit=button('Pick',()=>{
          fruit.disabled=true;api.tone(400+100*n,.2);n++;caption.textContent=n+' of 3';
          if(n===3)button('Take one to the kitchen',()=>{api.carry('🍎');go('floor1',28,14,()=>{api.carry(null);win('One apple for breakfast, two to share!','breakfast')})},'pancakes','primary');
        },'apple');
      }
    });
  }
  function telescope(){
    const views=[['The observatory',40,45,'What is floating above the dome?',['🪐','🚲','🐱']],['The greenhouse',68,58,'What grows inside the glass house?',['🌱','🧸','🎹']],['The village',51,57,'What runs on the curving tracks?',['🚂','🐟','🌙']]];
    page('Through the telescope','Find the striped balloon, then take a closer look.');
    views.forEach(([name,x,y,question,answers],i)=>button(name,()=>{
      page(name,question,telescope);
      const view=el('div',dialog,'','view');view.style.backgroundImage='url("art/islands.jpg")';
      view.style.backgroundPosition=((x*8.5-50)/7.5)+'% '+((y*3.64-50)/2.64)+'%';
      dialog.insertBefore(view,grid);
      const balloon=button('Spot the balloon',()=>{balloon.remove();caption.textContent=question;answers.forEach((_,j)=>{
        const a=answers[(j+i+1)%3];button(['Planet','Bike','Cat','Plants','Teddy','Piano','Train','Fish','Moon'][3*i+answers.indexOf(a)],()=>{
          if(a!==answers[0]){caption.textContent='Look again. '+question;return}
          win('You spotted '+name.toLowerCase()+'!','view'+i);
        },a);
      })},'🎈','',view);
      caption.textContent='Tap the balloon to zoom in.';balloon.onclick=((fn)=>()=>{view.style.backgroundSize='850% auto';fn()})(balloon.onclick);
      view.style.backgroundSize='600% auto';
    },state().discoveries.includes('view'+i)?'ui_star':'🎈'));
  }
  function lullaby(){
    if(!state().lullaby&&!state().done.some(k=>['calm','ethan','abc'].includes(k)))return promptQuest(['ethan','calm','abc'],'Help Ethan first, then choose a little song for him.');
    const baby=api.baby();
    go(baby[0],baby[1],baby[2],()=>{
      page('A song for Ethan','Which sound would he like tonight? Both are gentle.');
      [['Moon bells',[523,392,330,262],'i_moon'],['Ocean hum',[262,294,330,294,262],'🌊']].forEach(([label,notes,pic],i)=>button(label,()=>{
        dialog.close();api.soothe();notes.forEach((f,j)=>api.tone(f,1.2,i?'sine':'triangle',.07,j*.55));toast(pic==='i_moon'?'🌙':pic,'Sleep tight, Ethan');
      },pic));
    });
  }
  function ride(){
    page('A kindness ride','Deliver a drawing to the neighbor with a sunflower mailbox. Take as long as you like.');
    dialog.insertBefore(api.pictureCanvas(state().frame||state().pictures[0]||'0'),grid);
    button('Start riding',()=>go('circle',54,34,()=>{
      api.cycle(true);visit('circle',65,45,()=>{
        api.cycle(false);page('Which mailbox?','Look for the sunflower on the letter.');
        for(const pic of ['apple','sunflower','teddy'])button(pic,()=>{
          if(pic!=='sunflower'){caption.textContent='Try the yellow flower. There’s no hurry.';return}
          go('circle',52,36,()=>win('Your neighbor loved the drawing!','delivery'));
        },pic);
      });
    }),'i_bike','primary');
  }
  function wordMenu(){
    const s=state();if(!s.words.length)return promptQuest(['ukr','alb'],'Learn with Aunt Sofiya or Tato first.');
    page('Kitchen words','Who will give you a clue?');
    for(const lang of s.words.filter(k=>['sq','uk'].includes(k)))button(lang==='uk'?'Ukrainian':'Albanian',()=>go('floor1',28,14,()=>{
      const words=['apple','bread','milk','water'],lg=api.LANG[lang],key=words[Math.floor(Math.random()*4)];
      page('Listen and find','Tap the picture that matches the word.');say(lg.p+key);
      for(const k of words){
        const b=button('',()=>{if(k===key){say(lg.p+k);win(lg.w[k]+' · '+k,'word'+lang+k)}else say(lg.p+key)},k==='milk'?'milkglass':k);
        b.setAttribute('aria-label',k);if(k===key)delay(()=>{b.classList.add('correct');caption.textContent=lg.w[key]},5500);
      }
      button('Listen again',()=>say(lg.p+key),'ui_speaker');
    }),lang==='uk'?'@sofiya':'@dad');
  }
  function memories(){
    const s=state(),root=by('memories');root.replaceChildren();
    const entries=(s.memories.length?s.memories:s.done.filter(k=>k!=='bed').slice(-3)).map(k=>quests().find(q=>q.id===k)).filter(Boolean);
    by('nightSub').textContent='Which moment did you love most?';
    const story={cat:'You fed Vincent. He purred!',abc:'You read to little Ethan.',plant:'You planted an orchard with Grandpa.',cook:'You cooked with Mama.',piano:'You made music with Giorgio.',paint:'You painted a picture.',calm:'You helped Ethan feel safe.',bike:'You rode with your friends.',bak:'You baked with Grandma Luli.'};
    for(const q of entries){
      const b=button(q.t,()=>{
        s.favorite=q.id;save();for(const item of root.children)item.classList.toggle('selected',item===b);
        by('nightSub').textContent=story[q.id]||'My favorite today · '+q.t;say(q.vo);
      },q.who?'@'+q.who:api.icon(q),s.favorite===q.id?'selected':'',root);
    }
    if(s.songs.length===4){
      api.pnLoad();echo(s.songs);
      button('Our song',()=>echo(s.songs),'i_music','',root);
    }
  }
  function confirm(action,fn){
    const a=11+Math.floor(Math.random()*8),b=3+Math.floor(Math.random()*6);
    const labels={skip:'Skip this day and clear its checklist',restart:'Restart this day and clear its checklist',reset:'Start over and clear all days and rewards',restore:'Swap this day with your last backup'};
    page('For grown-ups',labels[action]+'? We’ll keep a backup of the current game.',null);
    const input=document.createElement('input');input.type='number';input.inputMode='numeric';input.setAttribute('aria-label','Answer');
    const question=el('label',dialog,a+' + '+b+' = ');question.append(input);dialog.insertBefore(question,grid);
    button('Cancel',()=>dialog.close());
    button('Confirm',()=>{if(Number(input.value)!==a+b){input.value='';input.focus();input.placeholder='Try again';return}dialog.close();fn()},null,'primary');
  }
  function labels(){
    by('dayMode').textContent=state().short?'Short day · 3 + bedtime':'Full day · All quests';
    by('renderMode').textContent=state().smooth?'Graphics · Smooth':'Graphics · Detailed';
  }
  by('albumButton').onclick=()=>{if(!api.locked()){api.pauseTrip();home()}};
  by('dayMode').onclick=day;
  by('restore').onclick=()=>api.adult('restore');
  by('renderMode').onclick=()=>{state().smooth=!state().smooth;api.graphics();save();labels()};
  labels();
  return {home,dialog,memories,replay,confirm,found,gallery,harvest,telescope,labels};
}
