const $=id=>document.getElementById(id);
const partialRefresh=DATA.check.status!=='verified_all_seven_listings';
const completeCovered=DATA.check.covered_sources_complete===true;
const retainedSample=partialRefresh&&!completeCovered;
const sampleDate=DATA.check.last_verified_review_sample_date||DATA.check.last_complete_date;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const philips=sku=>`https://www.philips.de/c-p/${sku.replace('/','_')}/video-babyphone-premium`;
const source=r=>r.source_url||(r.platform==='Amazon.de'?DATA.sources.amazon:r.platform==='bol.com'?DATA.sources.bol871:philips(r.reviewed_sku));
const starLabel=r=>Number.isInteger(r.stars)?r.stars+'★':'Stars unavailable';
const filtered=()=>DATA.reviews.filter(r=>$('platform').value==='all'||r.platform===$('platform').value);
const fmtDate=s=>new Date(s+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
$('date').textContent=fmtDate(DATA.date);
$('freshness').textContent=(DATA.check.amazon_live?'Checked '+fmtDate(DATA.date)+'. ':'Checked '+DATA.check.checked_at_hong_kong.slice(0,16).replace('T',' ')+' HKT. ')+DATA.check.freshness;
const isWeekday=date=>![0,6].includes(new Date(date+'T12:00:00Z').getUTCDay());
function previousWeekday(date){
 const day=new Date(date+'T12:00:00Z');
 do{day.setUTCDate(day.getUTCDate()-1);}while([0,6].includes(day.getUTCDay()));
 return day.toISOString().slice(0,10);
}
function poolKeys(data,platform,date=data.date){
 return Object.keys(data.ratingHistory?.[date]||{}).filter(k=>platform==='all'||k===platform||k.startsWith(platform+':'));
}
function dailyChanges(data,platform,comparisonDate=previousWeekday(data.date)){
 const yesterday=comparisonDate,current=data.ratingHistory?.[data.date]||{},previous=data.ratingHistory?.[yesterday]||{};
 const stars=[5,4,3,2,1],valid=p=>p?.complete&&stars.every(s=>Number.isInteger(p.histogram?.[s]));
 const groups=poolKeys(data,platform).map(name=>{
  const now=current[name],before=previous[name],same=now.scope===before?.scope,comparable=same&&valid(now)&&valid(before);
  const identifiable=comparable&&Array.isArray(now.records)&&Array.isArray(before.records),known=new Set((before?.records||[]).map(r=>r.id));
  const previouslyTracked=Object.entries(data.ratingHistory||{}).some(([date,pools])=>date<data.date&&pools[name]?.scope===now.scope);
  const recoveryIds=new Set(now.backfill_ids||[]),coverageBackfill=!before&&!previouslyTracked&&valid(now),todayCount=now.rating_count??null,yesterdayCount=before?.rating_count??null;
  return {name,comparable,identifiable,coverageBackfill,recoveredCount:recoveryIds.size,todayCount,yesterdayCount,referenceDate:null,
   net:same&&todayCount!==null&&yesterdayCount!==null?todayCount-yesterdayCount:null,
   rows:stars.map(star=>({star,today:valid(now)?now.histogram[star]:null,yesterday:valid(before)?before.histogram[star]:null,
    added:identifiable?now.records.filter(r=>r.stars===star&&!known.has(r.id)&&!recoveryIds.has(r.id)).length:null,
    recovered:(now.records||[]).filter(r=>r.stars===star&&recoveryIds.has(r.id)).length,
    net:comparable?now.histogram[star]-before.histogram[star]:null}))};
 });
 const counted=groups.filter(g=>g.net!==null),total=counted.length?{names:counted.map(g=>g.name),today:counted.reduce((n,g)=>n+g.todayCount,0),yesterday:counted.reduce((n,g)=>n+g.yesterdayCount,0),net:counted.reduce((n,g)=>n+g.net,0),complete:counted.length===groups.length}:null;
 return {yesterday,groups,total};
}

function combinedChanges(changes){
 const eligible=changes.groups.filter(g=>g.net!==null);
 const currentKnown=changes.groups.filter(g=>g.rows.every(r=>r.today!==null));
 const groups=eligible.length?eligible:currentKnown.length?currentKnown:changes.groups;
 const aggregate=(pick)=>{const values=groups.map(pick);return values.length&&values.every(v=>v!==null&&v!==undefined)?values.reduce((a,b)=>a+b,0):null;};
 const cached=groups.filter(g=>g.referenceDate);
 const identifiable=groups.length>0&&groups.every(g=>g.identifiable);
 return {names:groups.map(g=>g.name),cached,identifiable,
  excluded:changes.groups.filter(g=>!groups.includes(g)).map(g=>g.name),
  rows:[5,4,3,2,1].map((star,i)=>{
   const yesterday=aggregate(g=>g.rows[i].yesterday??g.rows[i].savedYesterday);
   const today=aggregate(g=>g.rows[i].today);
   const comparable=groups.every(g=>g.comparable||g.referenceDate);
   return {star,yesterday,today,delta:identifiable?aggregate(g=>g.rows[i].added):comparable&&today!==null&&yesterday!==null?today-yesterday:null};
  })};
}
function renderChanges(changes,selected){
 if(partialRefresh){renderPartialChanges(changes,selected);return;}
 const expectedDate=changes.yesterday;
 let earlierDate=null;
 const signed=n=>n>0?'+'+n:String(n),value=n=>n===null?'&mdash;':n;
 const comparable=changes.groups.filter(g=>g.comparable),backfill=changes.groups.filter(g=>g.coverageBackfill),hasBackfill=backfill.length>0||changes.groups.some(g=>g.recoveredCount);
 const aggregate=(groups,pick)=>groups.length&&groups.every(g=>pick(g)!==null)?groups.reduce((n,g)=>n+pick(g),0):null;
 const previousLabel=earlierDate?'Last verified · '+fmtDate(earlierDate):new Date(DATA.date+'T12:00:00Z').getUTCDay()===1?'Last Friday':'Previous weekday';
 $('change-dates').textContent=fmtDate(DATA.date)+' vs '+fmtDate(changes.yesterday)+' · '+previousLabel+' · Hong Kong dates';
 const total=changes.total,backfillTotal=backfill.reduce((n,g)=>n+g.todayCount,0)+changes.groups.reduce((n,g)=>n+g.recoveredCount,0),newIds=comparable.reduce((n,g)=>n+g.rows.reduce((a,r)=>a+(r.added||0),0),0),allIdentifiable=comparable.length>0&&comparable.every(g=>g.identifiable);
 $('change-summary').innerHTML=total?'<div class="change-total"><strong>'+signed(allIdentifiable?newIds:total.net)+'<small> '+(allIdentifiable?'newly observed':'net count change')+'</small></strong><div>'+total.yesterday+' previous → '+total.today+' comparable<small>'+(hasBackfill?'Includes '+backfillTotal+' recovered older reviews; excluded from newly observed':'Same verified review pools')+'</small></div></div>':'<p class="footnote">Previous weekday comparison unavailable.</p>';
 const rows=[5,4,3,2,1].map((star,i)=>({star,today:aggregate(changes.groups,g=>g.rows[i].today),yesterday:aggregate(comparable,g=>g.rows[i].yesterday),delta:aggregate(comparable,g=>g.rows[i].added),coverage:backfill.reduce((n,g)=>n+g.rows[i].today,0)+changes.groups.reduce((n,g)=>n+g.rows[i].recovered,0)}));
 const starTotal=rows.every(r=>r.today!==null)?rows.reduce((n,r)=>n+r.today,0):null;
 const bar=r=>r.today===null?'<span class="unavailable">Unavailable</span>':starTotal===0?'<span class="unavailable">No ratings</span>':'<div class="distribution-cell"><div class="distribution-track"><i style="width:'+r.today/starTotal*100+'%"></i></div><span>'+(r.today/starTotal*100).toFixed(1)+'%</span></div>';
 $('daily-changes').innerHTML='<div class="table-scroll distribution-comparison"><table aria-label="Rating distribution and count changes"><thead><tr><th>Star</th><th>Today’s distribution</th><th>'+previousLabel+'</th><th>Newly observed</th>'+(hasBackfill?'<th>Recovered older</th>':'')+'<th>Today total</th></tr></thead><tbody>'+rows.map(r=>'<tr><th>'+r.star+' ★</th><td>'+bar(r)+'</td><td>'+value(r.yesterday)+'</td><td>'+(r.delta===null?'<span class="unavailable">Unavailable</span>':'<span class="delta-badge '+(r.delta?'positive':'unchanged')+'">'+signed(r.delta)+'</span>')+'</td>'+(hasBackfill?'<td>'+signed(r.coverage)+'</td>':'')+'<td class="today-count">'+value(r.today)+'</td></tr>').join('')+'</tbody></table></div>';
 $('change-note').textContent=(hasBackfill?'Recovered older reviews: '+backfillTotal+' July-dated Philips records surfaced today and are separated from newly observed October records. ':'')+(total?'Net observed count: '+total.yesterday+' → '+total.today+' ('+signed(total.net)+'), including recovered older reviews. Newly observed IDs were absent from the previous weekday snapshot; this is not a count of reviews posted today. ':'')+'Today total includes every verified pool in this selection. '+(changes.groups.some(g=>!g.comparable&&!g.coverageBackfill)?'A selected pool lacks comparable previous-weekday coverage; its change is unavailable. ':'')+(DATA.check.identity_audit?.deleted_ids?.length||DATA.check.identity_audit?.changed_star_ids?.length?'Existing-review deletions or star edits are recorded separately from newly observed IDs. ':DATA.check.identity_audit?.audit_complete===false?'Partial access cannot establish deletions or star edits. ':'No previous IDs disappeared or changed stars. ')+'Monday compares with Friday.';
 if(earlierDate){
  $('change-dates').textContent=fmtDate(DATA.date)+' vs '+fmtDate(earlierDate)+' · Since last verified snapshot · Hong Kong dates';
  $('change-summary').insertAdjacentHTML('beforeend','<p class="footnote"><strong>Previous weekday ('+fmtDate(expectedDate)+'): no saved snapshot.</strong> The comparison below is since '+fmtDate(earlierDate)+', not a one-day change.</p>');
  $('change-note').textContent='Same verified pools: '+total.yesterday+' → '+total.today+' ('+signed(total.net)+') since '+fmtDate(earlierDate)+'. Newly observed means first captured since that snapshot; posting dates may be earlier. '+(allIdentifiable?'All previous identities remain with unchanged stars. ':'Changes are net counts. ')+'The missing '+fmtDate(expectedDate)+' snapshot is not reconstructed from posting dates.';
 }
}


function amazonDistributionTable(amazon){
 const stars=[5,4,3,2,1], count=amazon.rating_count, written=amazon.written_count;
 const rows=stars.map(star=>({star,share:amazon.percent_by_star?.[star],reviews:amazon.written_by_star?.[star],only:0}));
 const knownWritten=rows.every(r=>Number.isSafeInteger(r.reviews)&&r.reviews>=0);
 const knownShares=rows.every(r=>Number.isFinite(r.share)&&r.share>=0&&r.share<=100);
 const canEstimate=knownWritten&&knownShares&&Number.isSafeInteger(count)&&count>0&&Number.isSafeInteger(written)&&written>=0&&written<=count&&rows.reduce((sum,r)=>sum+r.reviews,0)===written&&Math.abs(rows.reduce((sum,r)=>sum+r.share,0)-100)<=2.5;
 if(!canEstimate)return '<p>Insufficient data to estimate the distribution of ratings without a written review.</p>';
 const ratingOnly=count-written;
 // Adding one to the largest remaining deficit minimizes squared deviations from the percentage targets.
 for(let i=0;i<ratingOnly;i++){
  const deficit=r=>count*r.share/100-r.reviews-r.only;
  const next=rows.reduce((best,r)=>deficit(r)>deficit(best)?r:best);
  next.only++;
 }
 const reviewPoints=rows.reduce((sum,r)=>sum+r.star*r.reviews,0);
 const onlyPoints=rows.reduce((sum,r)=>sum+r.star*r.only,0);
 const average=(points,n)=>n?(points/n).toFixed(2):'—';
 const negative=rows.filter(r=>r.star<=2).reduce((sum,r)=>sum+r.only,0);
 const body=rows.map(r=>'<tr><th scope="row">'+r.star+' ★</th><td>'+r.share+'%</td><td>'+r.reviews+'</td><td>'+r.only+'</td><td>'+ (r.reviews+r.only)+'</td></tr>').join('');
 const takeaway=ratingOnly?'<p><strong>Estimated low ratings.</strong> '+negative+' of the '+ratingOnly+' ratings without a written review fall at one or two stars in this estimate.</p>':'';
 return '<h3>Amazon.de · Estimated overall rating distribution</h3><p class="footnote">SCD861/26 and SCD871/26 share this rating pool.</p><div class="table-scroll"><table aria-label="Estimated Amazon rating distribution"><thead><tr><th scope="col">Star rating</th><th scope="col">Amazon share</th><th scope="col">Written reviews</th><th scope="col">Ratings only (est.)</th><th scope="col">Total (est.)</th></tr></thead><tbody>'+body+'</tbody><tfoot><tr><th scope="row">Total</th><td>—</td><td>'+written+'</td><td>'+ratingOnly+'</td><td>'+count+'</td></tr><tr><th scope="row">Average / 5</th><td>—</td><td>'+average(reviewPoints,written)+'</td><td>'+average(onlyPoints,ratingOnly)+'</td><td>'+average(reviewPoints+onlyPoints,count)+'</td></tr></tfoot></table></div>'+takeaway+'<p class="footnote">The written-review counts come from Amazon’s review pages. We allocate the remaining ratings to fit Amazon’s displayed percentages as closely as possible while preserving those counts. The averages in the table are arithmetic means. Amazon displayed '+amazon.rating+'/5 on '+fmtDate(amazon.date)+'.</p>';
}

function renderPartialChanges(changes,selected){
 const current=DATA.ratingHistory[DATA.date]||{},previous=DATA.ratingHistory[changes.yesterday]||{},signed=n=>n>0?'+'+n:String(n);
 const groups=changes.groups.filter(g=>g.comparable),keys=groups.map(g=>g.name),known=keys.length>0;
 const currentKeys=changes.groups.filter(g=>g.rows.every(r=>r.today!==null)).map(g=>g.name),currentKnown=currentKeys.length>0;
 const rows=[5,4,3,2,1].map(star=>{let today=0,before=0,added=0,absent=0,recovered=0,comparableToday=0;
  for(const key of currentKeys)today+=current[key].histogram[star];
  for(const key of keys){const now=current[key],old=previous[key],oldIds=new Set(old.records.map(r=>r.id)),nowIds=new Set(now.records.map(r=>r.id)),backfills=new Set(now.backfill_ids||[]);
   comparableToday+=now.histogram[star];before+=old.histogram[star];added+=now.records.filter(r=>r.stars===star&&!oldIds.has(r.id)&&!backfills.has(r.id)).length;
   absent+=old.records.filter(r=>r.stars===star&&!nowIds.has(r.id)).length;recovered+=now.records.filter(r=>r.stars===star&&backfills.has(r.id)).length;}
  return {star,today,before,added,absent,recovered,comparableToday,net:comparableToday-before};});
 const sum=k=>rows.reduce((n,r)=>n+r[k],0),total=sum('today'),hasRecovered=sum('recovered')>0;
 $('change-dates').textContent=fmtDate(DATA.date)+' vs '+fmtDate(changes.yesterday)+' · Previous reporting weekday · Hong Kong dates';
 $('change-summary').innerHTML=known?'<div class="change-total"><strong>'+signed(sum('net'))+'<small> net review count change</small></strong><div>'+sum('before')+' previous → '+sum('comparableToday')+' comparable today<small>'+sum('added')+' newly observed · '+sum('absent')+' absent today'+(hasRecovered?' · '+sum('recovered')+' recovered older':'')+'</small></div></div>':'<p class="footnote">'+(currentKnown?'Current count verified; previous weekday comparison unavailable.':'Current comparable data unavailable. Missing data is not zero.')+'</p>';
 const value=n=>known?n:'Unavailable';
 $('daily-changes').innerHTML='<div class="table-scroll distribution-comparison"><table aria-label="Rating distribution and count changes"><thead><tr><th>Star</th><th>Today’s distribution</th><th>Previous weekday</th><th>Newly observed</th><th>Absent today</th>'+(hasRecovered?'<th>Recovered older</th>':'')+'<th>Net change</th><th>Today total</th></tr></thead><tbody>'+rows.map(r=>'<tr><th>'+r.star+' ★</th><td>'+(!currentKnown?'Unavailable':!total?'No ratings':'<div class="distribution-cell"><div class="distribution-track"><i style="width:'+r.today/total*100+'%"></i></div><span>'+(r.today/total*100).toFixed(1)+'%</span></div>')+'</td><td>'+value(r.before)+'</td><td>'+value(signed(r.added))+'</td><td>'+value(r.absent?'-'+r.absent:0)+'</td>'+(hasRecovered?'<td>'+value(signed(r.recovered))+'</td>':'')+'<td>'+value(signed(r.net))+'</td><td class="today-count">'+(currentKnown?r.today:'Unavailable')+'</td></tr>').join('')+'</tbody></table></div>';
 if(!currentKnown){const refs=changes.groups.map(g=>current[g.name]?.cached_star_breakdown).filter(Boolean);if(refs.length){const dates=[...new Set(refs.map(r=>r.last_verified_date))].map(fmtDate).join(', ');const counts=[5,4,3,2,1].map(s=>refs.reduce((n,r)=>n+(r.histogram[s]||0),0));$('daily-changes').insertAdjacentHTML('beforeend','<p class="footnote"><strong>Cached star distribution — last verified '+dates+':</strong> '+counts.map((n,i)=>(5-i)+'★ '+n).join(' · ')+'. These are retained counts, not today’s totals.</p>');}}
 if(currentKnown&&selected!=='Philips.de')$('daily-changes').insertAdjacentHTML('beforeend','<p class="footnote"><strong>Verified written-review star sample:</strong> '+total+' Amazon reviews. '+(DATA.check.amazon_live?.rating_only??'Additional')+' Amazon ratings have unknown stars; Philips and bol are excluded from this current star table. This is not the full all-platform rating distribution.</p>');
 const bolDistribution=current['bol.com']?.reported_star_counts||DATA.check.platforms['bol.com']?.reported_star_counts;
 if(selected==='bol.com' && bolDistribution){
  const bol=DATA.check.platforms['bol.com'];
  $('change-summary').textContent=bol.rating+'/5 from '+bol.written_count+' reviews';
  $('daily-changes').innerHTML='<div class="table-scroll"><table aria-label="Reported bol.com star counts"><thead><tr><th>Stars</th><th>Reviews</th></tr></thead><tbody>'+[5,4,3,2,1].map(star=>'<tr><th scope="row">'+star+' ★</th><td>'+bolDistribution[star]+'</td></tr>').join('')+'</tbody></table></div>';
  $('change-note').textContent='Source: bol.com review summary supplied on '+fmtDate(bol.star_counts_last_verified||bol.last_verified||DATA.date)+'. Daily changes by star are unavailable.';
  return;
 }
 const amazon=DATA.check.amazon_live||DATA.check.amazon_cached;
 if(amazon && selected==='all' && !changes.groups.every(g=>g.rows.every(r=>r.today!==null))){
  const combined=DATA.check.overall;
  $('change-summary').textContent=combined.current_available?combined.rating_count+' ratings across the three storefronts':'Combined rating count unavailable';
  $('daily-changes').innerHTML='<p class="footnote">The full combined distribution by star is unavailable.</p>';
  $('change-note').textContent='The Amazon.de view shows its written reviews, ratings without a review and estimated distribution by star.';
  return;
 }
 if(amazon && selected==='Amazon.de'){
  $('daily-changes').innerHTML=amazonDistributionTable(amazon);
  const observation=reportedScore(DATA.check,selected);
  $('change-summary').textContent=(observation?observation.rating.toFixed(1)+'/5 · '+scoreCredit(observation)+'. ':'')+'Distribution at '+fmtDate(amazon.date)+' · '+amazon.rating_count+' ratings · '+amazon.rating+'/5';
  $('change-note').textContent=(selected==='all'?'Exact combined counts by star are unavailable across the three storefronts. ':'')+(amazon.date===DATA.date&&amazon.previous_written_by_star?'Amazon written-review changes since '+fmtDate(changes.yesterday)+' (5★ to 1★): '+[5,4,3,2,1].map(s=>signed(amazon.written_by_star[s]-amazon.previous_written_by_star[s])).join(', ')+'. All-rating changes by star are unavailable.':'Amazon star changes since '+fmtDate(changes.yesterday)+' are unavailable.');
  return;
 }
 const bol=DATA.check.platforms['bol.com'];
 if(!known&&!currentKnown&&DATA.check.mixed_verification_sample)$('change-summary').innerHTML='<p class="footnote">'+esc(selected==='all'?DATA.check.comparison_scope:DATA.check.platforms[selected].note)+'</p>';
 $('change-note').textContent=known?'Comparable pools: '+keys.join(', ')+'. Newly observed and absent records are compared only with '+fmtDate(changes.yesterday)+'. Absence does not prove deletion. Monday compares with Friday.':selected==='bol.com'?bol.note+' Individual-star changes are unavailable.':DATA.check.comparison_scope+(currentKnown?' Current known Amazon review stars are shown above; full rating-star totals remain unavailable.':' Current star totals are unavailable. Retained stars are shown separately with their last verification date.');

}

// Daily snapshot history: no review-posting dates are used to reconstruct past totals.
function ratingTrend(data,platform,range='week'){
 const daysBack={week:7,month:30,year:365}[range]||7;
 const end=new Date(data.date+'T12:00:00Z');
 const windowStart=new Date(end.getTime()-(daysBack-1)*86400000).toISOString().slice(0,10);
 const history=data.ratingHistory||{},dates=Object.keys(history).filter(d=>d<=data.date).sort();
 const start=dates.length&&dates[0]>windowStart?dates[0]:windowStart;
 const platforms=poolKeys(data,platform),stars=[5,4,3,2,1];
 const scopes=Object.fromEntries(platforms.map(p=>[p,history[data.date]?.[p]?.scope]));
 const points=[];let previousScope=null;
 for(let cursor=new Date(start+'T12:00:00Z');cursor<=end;cursor.setUTCDate(cursor.getUTCDate()+1)){
  if([0,6].includes(cursor.getUTCDay()))continue;
  const date=cursor.toISOString().slice(0,10),histogram={1:0,2:0,3:0,4:0,5:0},cached=[];
  let available=true;const active=platforms.filter(p=>history[date]?.[p]&&(platform==='bol.com'||p!=='bol.com'||(history[date][p].rating_count??history[date][p].cached_rating_count)>0));
  for(const p of active){
   const entry=history[date]?.[p],reference=entry?.cached_star_breakdown;
   const valid=h=>h&&stars.every(s=>Number.isInteger(h[s])&&h[s]>=0);
   let histogramSource=entry?.complete&&valid(entry.histogram)?entry.histogram:null;
   if(!entry?.scope||entry.scope!==scopes[p]){available=false;continue;}
   if(!histogramSource&&reference?.scope===entry.scope&&valid(reference.histogram)){
    histogramSource=reference.histogram;cached.push(p+' stars last verified '+reference.last_verified_date);
   }
   if(!histogramSource){available=false;continue;}
   for(const s of stars)histogram[s]+=histogramSource[s];
  }
  if(!active.length)available=false;
  const scopeKey=active.join("|");const coverageChanged=active.length>0&&previousScope!==null&&scopeKey!==previousScope;if(active.length)previousScope=scopeKey;
  let total=available?stars.reduce((n,s)=>n+histogram[s],0):null;
  const reported=available?[]:active.flatMap(name=>{
   const entry=history[date]?.[name];
   return entry?.scope===scopes[name]&&Number.isFinite(entry.displayed_average)&&Number.isInteger(entry.rating_count)?
    [{platform:name,average:entry.complete&&entry.rating_count>0?stars.reduce((sum,s)=>sum+s*entry.histogram[s],0)/entry.rating_count:entry.displayed_average,count:entry.rating_count}]:[];
  });
  const estimated=!available&&platform==='all'&&active.length>0&&reported.length===active.length&&reported.reduce((n,r)=>n+r.count,0)>0;
  const estimateCount=estimated?reported.reduce((n,r)=>n+r.count,0):null;
  const average=estimated?Math.round(reported.reduce((n,r)=>n+r.average*r.count,0)/estimateCount*100)/100:total?Math.round(stars.reduce((n,s)=>n+s*histogram[s],0)*100/total)/100:null;
  const daily=data.check_history?.[date];
  if(daily?.amazon_cached && daily.overall?.current_available===false){
   const p=daily.platforms[platform],fresh=p&&!p.cached;
   const observation=reportedScore(daily,platform);
   points.push({date,stars:null,total:fresh?p.rating_count:null,average:null,knownStarCount:null,unknownStarCount:null,reported:observation?.date===date?[{...observation,platform,average:observation.rating}]:fresh?[{platform,average:p.rating,count:p.rating_count}]:[],cached:[],starCached:[],estimated:false,coverageChanged,scope:active});
   continue;
  }
  const screenshot=data.check_history?.[date]?.amazon_screenshot;
  if(screenshot&&screenshot.recorded_at.slice(0,10)===date&&(platform==='Amazon.de'||platform==='all')){
    reported.push({platform:'Amazon.de (screenshot)',average:screenshot.rating,count:screenshot.rating_count});
    if(platform==='Amazon.de'){points.push({date,stars:histogram,knownStarCount:stars.reduce((n,s)=>n+histogram[s],0),retainedOnly:true,partialStars:true,total:null,average:null,unknownStarCount:null,cached,starCached:cached,reported,estimated:false,coverageChanged,scope:active});continue;}
  }
  const bol=history[date]?.['bol.com'];
  if(platform==='bol.com' && bol?.reported_star_counts){
   points.push({date,stars:bol.reported_star_counts,total:bol.rating_count,knownStarCount:bol.rating_count,unknownStarCount:0,average:null,reported:[{platform,average:bol.displayed_average,count:bol.rating_count}],cached:[],starCached:[],estimated:false,coverageChanged,scope:active});
   continue;
  }
  const live=data.check_history?.[date]?.amazon_live;
  if(live?.readable_count && platform==='Philips.de'){const p=data.check_history[date].platforms[platform];points.push({date,stars:null,total:p.rating_count,knownStarCount:null,unknownStarCount:null,average:null,reported:[{platform,average:p.rating,count:p.rating_count}],cached:[],starCached:[],estimated:false,coverageChanged,scope:active});continue;}
  if(live && (platform==='Amazon.de'||platform==='all')){
   const combined=platform==='all',overall=data.check_history[date].overall;
   points.push({date,stars:combined?null:live.written_by_star,knownStarCount:combined?null:live.written_count,unknownStarCount:combined?null:live.rating_only,partialStars:!combined,total:combined?overall.rating_count:live.rating_count,average:combined?overall.rating:null,reported:combined?[]:[{platform:'Amazon.de',average:live.rating,count:live.rating_count}],cached:[],starCached:[],estimated:combined,coverageChanged,scope:active});
   continue;
  }
  const aggregatePools=data.check_history?.[date]?.aggregate_rating_pools;
  if(aggregatePools&&(platform==='all'||platform==='Amazon.de')){
   const pools=aggregatePools.filter(p=>platform==='all'||p.platform===platform),count=pools.reduce((n,p)=>n+p.count,0);
   const knownStarCount=stars.reduce((n,s)=>n+histogram[s],0),unknownStarCount=Math.max(0,count-knownStarCount);
   points.push({date,stars:knownStarCount?histogram:null,knownStarCount,unknownStarCount,partialStars:unknownStarCount>0,starCached:cached,total:count,average:pools.reduce((n,p)=>n+p.rating*p.count,0)/count,cached:[],reported:[],estimated:true,coverageChanged,scope:active});
  }
  else {
   const knownStarCount=stars.reduce((n,s)=>n+histogram[s],0);
   points.push({date,stars:knownStarCount?histogram:null,knownStarCount,partialStars:!available&&knownStarCount>0,retainedOnly:!available&&knownStarCount>0,unknownStarCount:null,total:total??estimateCount,average,cached,starCached:cached,reported:estimated?[]:reported,estimated,coverageChanged,scope:active});
  }
 }
 return {points,platforms,firstRecorded:dates[0]||null,windowStart,daysBack};
}
// Single-day mode is retrospective review volume by the review's displayed posting date.
function singleDayStarTrend(data,platform,range='week'){
 const daysBack={week:7,month:30,year:365}[range]||7,end=new Date(data.date+'T12:00:00Z');
 const windowStart=new Date(end.getTime()-(daysBack-1)*86400000).toISOString().slice(0,10);
 const platforms=platform==='all'?[...new Set(data.reviews.map(r=>r.platform))]:[platform],seen=new Set();
 const reviews=data.reviews.filter(r=>{
  if(!platforms.includes(r.platform)||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||r.date>data.date)return false;
  const key=r.key||[r.platform,r.reviewer,r.date].join('|');if(seen.has(key))return false;seen.add(key);return true;
 });
 const earliest=reviews.reduce((date,r)=>r.date<date?r.date:date,data.date),start=earliest>windowStart?earliest:windowStart;
 const points=[];for(let cursor=new Date(start+'T12:00:00Z');cursor<=end;cursor.setUTCDate(cursor.getUTCDate()+1)){
  if([0,6].includes(cursor.getUTCDay()))continue;
  points.push({date:cursor.toISOString().slice(0,10),stars:reviews.length?{1:0,2:0,3:0,4:0,5:0}:null,total:reviews.length?0:null,unknownStars:0,cached:[],evidence:'captured reviews by posting date'});
 }
 const byDate=new Map(points.map(p=>[p.date,p]));for(const r of reviews){const p=byDate.get(r.date);if(!p)continue;p.total++;if([1,2,3,4,5].includes(r.stars))p.stars[r.stars]++;else p.unknownStars++;}
 for(const p of points)if(p.unknownStars){p.stars=null;p.evidence+='; '+p.unknownStars+' individual stars unavailable';}
 return {points,platforms,daysBack};
}

const hiddenTrendStars=new Set();
function trendLineChart(points,series,{title,average=false,unit='Rating count',chartId}){
 const width=480,height=200,left=34,right=18,top=24,bottom=34;
 const plotHeight=height-top-bottom,plotWidth=width-left-right;
 const maxValue=average?5:Math.max(1,...points.flatMap(p=>series.map(s=>s.value(p)??0)));
 const tickStep=average?1:Math.max(1,Math.ceil(maxValue/4));
 const maximum=average?5:Math.ceil(maxValue/tickStep)*tickStep;
 const minimum=average?1:0;
 const x=i=>left+plotWidth*(points.length===1?.5:i/(points.length-1));
 const y=n=>top+plotHeight-(n-minimum)/(maximum-minimum)*plotHeight;
 const id=chartId||(average?'average-line':'stars-line');
 let svg='<svg viewBox="0 0 '+width+' '+height+'" role="img" aria-labelledby="'+id+'-title"><title id="'+id+'-title">'+esc(title)+'</title>';
 for(let n=minimum;n<=maximum;n+=tickStep){svg+='<line class="trend-grid" x1="'+left+'" x2="'+(width-right)+'" y1="'+y(n)+'" y2="'+y(n)+'"/><text class="trend-axis" x="'+(left-8)+'" y="'+(y(n)+4)+'" text-anchor="end">'+n+'</text>';}
 svg+='<text class="trend-axis" x="'+left+'" y="12">'+(average?'Average / 5':esc(unit))+'</text>';
 const labelEvery=Math.max(1,Math.ceil((points.length-1)/5));
 points.forEach((p,i)=>{
  if(i%labelEvery===0||i===points.length-1&&i%labelEvery>labelEvery/2){
   const label=new Date(p.date+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
   svg+='<text class="trend-axis" x="'+x(i)+'" y="'+(height-12)+'" text-anchor="'+(i===0?'start':i===points.length-1?'end':'middle')+'">'+esc(label)+'</text>';
  }
 });
 if(!average&&points.length&&points[points.length-1].stars===null){
  const lastX=x(points.length-1);
  svg+='<line x1="'+lastX+'" x2="'+lastX+'" y1="'+top+'" y2="'+(height-bottom)+'" stroke="#b48232" stroke-dasharray="3 4"/><text class="trend-missing" x="'+(lastX-7)+'" y="'+(top+plotHeight*.5)+'" text-anchor="end">Breakdown unavailable</text>';
 }
 for(const s of series){
  points.forEach((p,i)=>{
   const value=s.value(p),prev=i?points[i-1]:null,previousValue=prev?s.value(prev):null;
   if(value===null)return;
   if(s.bridgeFrom&&prev&&prev.date===previousWeekday(p.date)&&previousValue===null){
    const bridgeValue=s.bridgeFrom(prev);
    if(Number.isFinite(bridgeValue)){
     const bridgeLabel=fmtDate(prev.date)+' to '+fmtDate(p.date)+' · '+s.bridgeDescription+'; visual connection only, not a like-for-like rating change';
     svg+='<line class="coverage-bridge" x1="'+x(i-1)+'" y1="'+y(bridgeValue)+'" x2="'+x(i)+'" y2="'+y(value)+'" stroke="'+s.colour+'" stroke-width="2.2" stroke-dasharray="5 4" aria-label="'+esc(bridgeLabel)+'"><title>'+esc(bridgeLabel)+'</title></line>';
    }
   }
   if(previousValue!==null&&!s.isolated)svg+='<line x1="'+x(i-1)+'" y1="'+y(previousValue)+'" x2="'+x(i)+'" y2="'+y(value)+'" stroke="'+s.colour+'" stroke-width="2.2"'+(p.cached.length||prev.cached.length||p.estimated||prev.estimated||p.coverageChanged?' stroke-dasharray="5 4"':s.dash?' stroke-dasharray="'+s.dash+'"':'')+'/>';
   const detail=s.tooltip?s.tooltip(p,value):fmtDate(p.date)+' · '+s.label+': '+(average?value.toFixed(2)+'/5':value)+(p.cached.length?' · cached: '+p.cached.join('; '):p.evidence?' · '+p.evidence:' · verified');
   svg+='<circle tabindex="0" class="line-point" cx="'+x(i)+'" cy="'+y(value)+'" r="'+(s.radius||3.5)+'" fill="'+(p.cached.length?'white':s.colour)+'" stroke="'+s.colour+'" stroke-width="1.7" aria-label="'+esc(detail)+'"><title>'+esc(detail)+'</title></circle>';
   if(average&&(points.length<=7||s.isolated&&i===points.length-1))svg+='<text class="trend-total" x="'+x(i)+'" y="'+(y(value)-9)+'" text-anchor="'+(i===0?'start':i===points.length-1?'end':'middle')+'">'+(s.labelValue?s.labelValue(value):value.toFixed(2)+(p.coverageChanged?'‡':p.estimated?'†':''))+(p.cached.length?'*':'')+'</text>';
  });
 }
 if(!series.some(s=>points.some(p=>s.value(p)!==null)))svg+='<text class="trend-axis" x="'+width/2+'" y="'+height/2+'" text-anchor="middle">No comparable ratings available</text>';
 return svg+'</svg>';
}
function reportedScore(check,platform){
 const observation=check?.platforms?.[platform]?.score_observation;
 if(!Number.isFinite(observation?.rating) || observation.date>check.date || observation.date<check.platforms[platform].last_verified)return null;
 return observation;
}

function scoreCredit(observation){
 return 'User-reported '+fmtDate(observation.date);
}

function reportedCountLabel(report){
 if(report.source==='user')return scoreCredit(report);
 return report.count+(report.platform==='Philips.de'?' reviews':' ratings');
}

function amazonVolume(check,date){
 const live=check?.amazon_live;
 const platform=check?.platforms?.['Amazon.de'];
 const fresh=live?.date===date;
 if(!fresh && (!platform || platform.cached || platform.last_verified!==date || !Number.isInteger(check.sources_checked?.amazon?.shared_count)))return null;
 const total=fresh?live.rating_count:check.sources_checked.amazon.shared_count;
 const written=fresh?live.written_count:platform.written_count;
 if(!Number.isSafeInteger(total)||!Number.isSafeInteger(written)||written<0||total<written)return null;
 return {written,only:total-written,total};
}

function renderAmazonVolume(platform,dates){
 const panel=$('amazon-volume');
 panel.hidden=platform!=='Amazon.de';
 if(panel.hidden)return;
 const history={...DATA.check_history,[DATA.date]:DATA.check};
 const points=dates.map(({date})=>({date,cached:[],counts:amazonVolume(history[date],date)}));
 const series=[
  {key:'written',label:'Written reviews',colour:'#24745e'},
  {key:'only',label:'Ratings only',colour:'#98621c'},
  {key:'total',label:'Total ratings',colour:'#49699a'}
 ].map(s=>({...s,value:p=>p.counts?.[s.key]??null}));
 const lastDate=Object.keys(history).filter(date=>date<=DATA.date&&amazonVolume(history[date],date)).sort().pop();
 const last=lastDate&&amazonVolume(history[lastDate],lastDate);
 const priorDate=lastDate&&previousWeekday(lastDate);
 const prior=lastDate===DATA.date&&priorDate&&amazonVolume(history[priorDate],priorDate);
 $('amazon-volume-date').textContent=last?'Verified '+fmtDate(lastDate)+(prior?' · Changes since '+fmtDate(priorDate):lastDate!==DATA.date?' · Current counts unavailable':''):'No verified shared-pool totals available.';
 $('amazon-volume-totals').innerHTML=series.map(s=>{
  const delta=last&&prior?last[s.key]-prior[s.key]:null;
  return '<div><span class="volume-series-label"><i style="background:'+s.colour+'"></i>'+s.label+'</span><strong>'+ (last?last[s.key]:'—')+'</strong>'+(delta===null?'':'<small>'+(delta>0?'+':'')+delta+'</small>')+'</div>';
 }).join('');
 $('amazon-volume-chart').innerHTML=trendLineChart(points,series,{title:'Amazon.de written reviews, ratings only and total ratings by weekday',unit:'Count',chartId:'amazon-volume-line'});
 $('amazon-volume-history').innerHTML=points.slice().reverse().map(p=>'<tr><th scope="row">'+fmtDate(p.date)+'</th>'+series.map(s=>'<td>'+(s.value(p)??'Unavailable')+'</td>').join('')+'</tr>').join('');
}

function renderTrend(){
 const platform=$('platform').value,range=$('trend-range').value||'week';
 const trend=ratingTrend(DATA,platform,range),stars=[5,4,3,2,1];
 renderAmazonVolume(platform,trend.points);
 const single=$('star-trend-mode').value==='single';
 const starTrend=single?singleDayStarTrend(DATA,platform,range):{...trend,points:trend.points.map(p=>({...p,cached:p.starCached||p.cached,evidence:p.retainedOnly?'Retained stars; current total unavailable':p.partialStars?p.knownStarCount+' known stars; '+p.unknownStarCount+' additional ratings have unknown stars. Mixed verification dates; not a complete current distribution.':p.evidence}))};
 const colours={5:'#24745e',4:'#639bcc',3:'#cf9e2f',2:'#cc7750',1:'#a45270'};
 $('trend-base').textContent='Weekday snapshots · '+(platform==='all'?'All verified pools':platform)+' · last '+trend.daysBack+' days';
 const reportedPlatforms=[...new Set(trend.points.flatMap(p=>p.reported.map(r=>r.platform)))];
 const averageSeries=[{label:platform==='all'?'Combined average':'Average from known stars',colour:'#24745e',value:p=>p.average},
  ...reportedPlatforms.map((name,i)=>({label:name+' reported score',colour:['#b48232','#639bcc','#a45270'][i%3],isolated:true,radius:4.5,
   bridgeFrom:p=>p.average,
   bridgeDescription:platform==='all'?'Combined average switches to '+name+' only':'Individual-star average switches to the rounded platform score',
   value:p=>p.reported.find(r=>r.platform===name)?.average??null,
   labelValue:value=>value.toFixed(1)+'†',
   tooltip:(p,value)=>fmtDate(p.date)+' · '+name+' reported score: '+value.toFixed(1)+'/5 · '+reportedCountLabel(p.reported.find(r=>r.platform===name))+' · rounded platform score; not a combined average'
  }))];
 $('average-trend').innerHTML=trendLineChart(trend.points,averageSeries,{title:'Average rating over time, with separately labelled available platform scores',average:true});
 const latest=trend.points[trend.points.length-1],fresh=latest?.reported||[];
 const details=fresh.map(r=>r.platform+' '+r.average.toFixed(1)+'/5 · '+reportedCountLabel(r)).join('; ');
 $('average-status').innerHTML=fresh.length?'<strong>'+fmtDate(latest.date)+' · '+esc(details)+'</strong><span>† Amber point = reported platform score'+(platform==='all'?'; the combined average is unavailable.':'; individual-star average unavailable.')+' Historical green points use known individual stars. The dashed amber link connects the previous weekday; its rating basis changes, so it is not a like-for-like trend.</span>':
  latest?.average!==null&&latest?.average!==undefined?'<strong>'+fmtDate(latest.date)+' · '+latest.average.toFixed(2)+'/5'+(latest.estimated?' estimated':'')+'</strong><span>'+(latest.estimated?'Weighted estimate across '+latest.total+' ratings using rounded platform scores. Estimates use a different calculation from earlier exact means; missing weekday snapshots remain gaps.':'Average of known individual stars.'+(latest.coverageChanged?' ‡ Coverage expanded today; this is not a like-for-like change from the preceding point.':''))+'</span>':
  '<strong>'+fmtDate(DATA.date)+' · Current average unavailable</strong><span>The source did not provide enough current rating data. Earlier points retain their original dates.</span>';
 const todayChanges=dailyChanges(DATA,platform),currentGroups=todayChanges.groups.filter(g=>g.todayCount!==null);
 const countDetails=currentGroups.map(g=>{const entry=DATA.ratingHistory[DATA.date][g.name];return g.name+': '+g.todayCount+(entry.rating_sample_only?' known written-review stars':g.name==='Philips.de'?' reviews':' ratings')+(entry.listing_rating_count!==undefined&&entry.listing_rating_count!==g.todayCount?' ('+entry.listing_rating_count+' listing ratings before deduplication)':'')+(g.net!==null?' ('+(g.net>0?'+':'')+g.net+' since '+fmtDate(todayChanges.yesterday)+')':'');}).join('; ');
 $('star-status').innerHTML='<strong>'+fmtDate(DATA.date)+' · '+(countDetails?esc(countDetails):'Current counts unavailable')+'</strong><span>'+
  (latest?.stars?'Star breakdown is available for this snapshot.':countDetails?'The available platform total is verified; the current 1–5-star breakdown is unavailable. Missing stars are not zero.':'No fresh star breakdown was captured. Earlier points retain their original dates.')+'</span>';
 if(!single&&latest?.partialStars&&!latest.retainedOnly)$('star-status').innerHTML='<strong>'+fmtDate(latest.date)+' · '+latest.knownStarCount+' known stars / '+latest.total+' reported ratings</strong><span>'+stars.map(s=>s+'★ '+latest.stars[s]).join(' · ')+'. '+latest.unknownStarCount+' additional ratings have unknown individual stars and are excluded from these lines. '+(latest.starCached?.length?'Cached evidence: '+esc(latest.starCached.join('; '))+'. Other shown stars are verified for this snapshot. Hollow points and dashed lines mark the mixed verification dates.':'Amazon: '+latest.knownStarCount+' written-review stars verified '+fmtDate(latest.date)+'.')+' These are known counts, not a complete current distribution or verified daily additions.</span>';
 
 if(!single&&latest?.retainedOnly)$('star-status').innerHTML='<strong>'+fmtDate(latest.date)+' · '+latest.knownStarCount+' retained known stars; current total unavailable</strong><span>'+stars.map(s=>s+'★ '+latest.stars[s]).join(' · ')+'. Cached evidence: '+esc(latest.cached.join('; '))+'. Unknown stars are excluded; these are not fresh totals or daily changes.</span>';
 if(!single && DATA.check.amazon_live && platform==='all'){
  const live=DATA.check.amazon_live;
  $('star-status').innerHTML='<strong>'+fmtDate(DATA.date)+' · '+DATA.check.overall.rating_count+' ratings across three storefronts</strong><span>Exact combined counts by star are unavailable. Select Amazon.de to explore its review and rating counts.</span>';
 }
 $('trend-legend').innerHTML=stars.map(s=>'<button type="button" data-trend-star="'+s+'" aria-pressed="'+!hiddenTrendStars.has(s)+'" aria-label="Show '+s+'-star rating trend"><i style="background:'+colours[s]+'"></i>'+s+' ★</button>').join('');
 $('review-trend').innerHTML=trendLineChart(starTrend.points,stars.filter(s=>!hiddenTrendStars.has(s)).map(s=>({label:s+'-star ratings',colour:colours[s],value:p=>p.stars?.[s]??null,radius:2+s*.4,dash:s<=3?s+' 3':null,tooltip:(p,value)=>fmtDate(p.date)+' · '+s+'★: '+value+(p.retainedOnly?' · retained known subset; current total/unknown-star count unavailable':p.partialStars?' · known subset ('+p.knownStarCount+'/'+p.total+'); '+p.unknownStarCount+' stars unavailable':'')+(p.cached.length?' · '+p.cached.join('; '):'')+(p.partialStars?' · not a verified daily change':'')})),{title:single?'Single-day review counts by posting date and star rating':'Known accumulated star counts, including labelled cached evidence',unit:single?'Reviews on this date':'Known star counts'});
 const zeros=stars.filter(s=>starTrend.points.some(p=>p.stars)&&starTrend.points.every(p=>!p.stars||p.stars[s]===0));
 $('trend-zero-note').textContent=zeros.length?zeros.join(', ')+'-star counts are zero in the fully available historical chart snapshots; this does not imply zero in today’s incomplete rating pool. Select a star in the legend to hide or show its line.':'Select a star in the legend to hide or show its line.';
 $('star-mode-note').textContent=single?'Single day: captured written reviews on each displayed posting date. Not additions since the previous weekday’s check. A zero means no captured reviews dated that day; inaccessible reviews are excluded.':'Accumulated: known star counts at each saved snapshot, including labelled cached evidence. Unknown stars are excluded, not treated as zero; the reported rating total may be higher.';
 $('star-day-table').hidden=!single;
 $('star-day-body').innerHTML=single?starTrend.points.map(p=>'<tr><td>'+fmtDate(p.date)+'</td>'+stars.map(s=>'<td>'+(p.stars?.[s]??'—')+'</td>').join('')+'<td>'+(p.total??'—')+'</td></tr>').join(''):'';
 $('trend-note').textContent='History starts '+(trend.firstRecorded?fmtDate(trend.firstRecorded):'at the first snapshot')+'. Monday–Friday only. Friday connects to Monday. Hollow points use labelled cached evidence. ‡ and a dashed link mark a change in covered pools: 12 Amazon SCD861 ratings enter on 13 Oct; no earlier totals are reconstructed. On 23 Oct, 14 July-dated Philips reviews were recovered; this increases totals without implying new daily posting. Earlier unknown snapshots are not treated as zero. Today’s weekday comparison appears below.';
 $('star-mode-note').textContent+=' Weekend posting dates are hidden in Single day; those reviews remain in accumulated totals and analysis. '+(completeCovered?'All '+DATA.reviews.length+' Amazon + Philips review stars verified today; see bol’s current status.':partialRefresh?'Current stars incomplete; see each source verification date.':'All '+DATA.reviews.length+' current stars are verified.')+' Single day is retrospective, including newly covered reviews by their original posting dates. Reviews with unknown stars remain in review totals; their star breakdown is shown as unavailable.';
 $('trend-table').hidden=false;
 $('trend-table-body').innerHTML=trend.points.map(p=>{
 const reported=p.reported.map(r=>r.platform+': '+r.average.toFixed(1)+'/5').join('; ');
 const counts=p.reported.map(r=>r.platform+': '+r.count).join('; ');
 return '<tr><td>'+fmtDate(p.date)+'</td><td>'+(p.average===null?(reported?esc(reported)+'†':'—'):p.average.toFixed(2))+'</td>'+stars.map(s=>'<td>'+(p.stars?.[s]??'—')+'</td>').join('')+'<td>'+(p.total??(counts?esc(counts):'—'))+'</td><td>'+(p.retainedOnly?'Retained star subset; current total unavailable. '+esc(p.cached.join('; ')):p.partialStars?'Known star subset: '+p.knownStarCount+' of '+p.total+'; '+p.unknownStarCount+' unknown stars. '+esc((p.starCached||[]).join('; '))+'. Mean uses rounded platform scores.':p.estimated?'Estimated from rounded platform scores; exact combined star counts unavailable':p.reported.length?'Partial: reported platform score/count; star split unavailable':p.cached.length?esc(p.cached.join('; ')):p.total===null?'Unavailable':p.coverageChanged?'Verified; coverage expanded (‡)':'Verified')+'</td></tr>';
 }).join('');
}

function mentionNote(t){
 const selected=$('platform').value,name=t.sentiment+': '+t.key;
 const pick=x=>selected==='all'?x?.total:selected==='Philips.de'?x?.Philips:selected==='Amazon.de'?x?.Amazon:x?.Bol;
 if(DATA.check.theme_comparison_available===false)return (pick(DATA.check.longer_period_new_mentions?.[name])?'First observed since 13 Nov: +'+pick(DATA.check.longer_period_new_mentions[name])+' mentions; not a daily change.<br>':'')+'Daily mention changes versus '+fmtDate(DATA.check.theme_comparison_date)+' unavailable.'+(pick(DATA.check.coverage_mentions?.[name])?'<br>Recovered earlier reviews: +'+pick(DATA.check.coverage_mentions[name])+' mentions (access backfill, not daily growth).':'');
 const fresh=pick(DATA.check.new_mentions[name])||0,recovered=pick(DATA.check.coverage_mentions?.[name])||0;
 return 'Verified newly observed since '+fmtDate(DATA.check.theme_comparison_date)+': +'+fresh+' mentions'+(recovered?'<br>Recovered older reviews: +'+recovered+' mentions':'')+((pick(DATA.check.missing_mentions?.[name])||0)?'<br>Absent today: '+pick(DATA.check.missing_mentions[name])+' previously coded mentions':'');
}

function render(){
 const rows=filtered(),n=rows.length,total=$('platform').value==='all',selected=$('platform').value;
 const counts=total?DATA.check.overall:DATA.check.platforms[selected];
 const writtenCount=counts?.written_count;
 const ratingCount=counts?.rating_count;
 const countDate=counts?.cached?' · last verified '+fmtDate(counts.last_verified):'';
 const listed=retainedSample?rows.length:Object.entries(DATA.check.platforms).filter(([name])=>total||name===selected).reduce((sum,[,p])=>sum+(p.written_count||0),0);
 const matches=Object.entries(DATA.check.deduplication||{}).filter(([,m])=>total||DATA.reviews.find(r=>r.key===m.duplicate_of)?.platform===selected);
 const currentMatchIds=new Set(DATA.check.current_duplicate_review_ids||matches.map(([id])=>id));
 const matchCount=matches.filter(([id])=>currentMatchIds.has(id)).length;
 const breakdown=retainedSample?DATA.check.partial_coverage_note:total?'Amazon SCD871: '+DATA.check.sources_checked.amazon.count+' + Amazon SCD861: '+DATA.check.sources_checked.amazon861.count+' + Philips shared pool: '+DATA.check.platforms['Philips.de'].written_count+' + bol: '+(DATA.check.platforms['bol.com'].cached?'unavailable (excluded)':DATA.check.platforms['bol.com'].written_count)+'; verified listed total: '+listed+' listed reviews. The Philips shared pool is counted once.':'';
 $('review-count-note').innerHTML='<h3>'+listed+' listed reviews · '+n+' unique reviews analysed</h3><p class="footnote">'+breakdown+'</p><p>'+matchCount+' matching copies excluded from today’s total. '+(matchCount?'Matched pairs are counted once in combined ratings, charts and themes.':'The historical matched copies are not present in today’s capture; they are not subtracted again.')+' SKU cards use each review’s variant label; the Amazon shared pool is counted once.</p>'+(matches.length?'<details><summary>See '+matches.length+' historical matched review pairs</summary><div class="table-scroll"><table aria-label="Matched Amazon review pairs"><thead><tr><th>Reviewer</th><th>Why matched</th><th>Current status</th><th>SCD871</th><th>SCD861</th></tr></thead><tbody>'+matches.map(([id,m])=>'<tr><td>'+esc(m.reviewer)+'</td><td>'+esc(m.reason)+'</td><td>'+(currentMatchIds.has(id)?'Both copies observed; counted once':'Duplicate copy absent today; retained in history')+'</td><td><a href="https://www.amazon.de/-/en/portal/customer-reviews/srp/-/'+encodeURIComponent(m.duplicate_of)+'/" target="_blank" rel="noopener">Source ↗</a></td><td><a href="https://www.amazon.de/-/en/portal/customer-reviews/srp/-/'+encodeURIComponent(id)+'/" target="_blank" rel="noopener">Source ↗</a></td></tr>').join('')+'</tbody></table></div><p class="footnote">Text matches do not establish that only one purchase was made. Today: '+listed+' listed − '+matchCount+' matching copies = '+(listed-matchCount)+' unique listed reviews.</p></details>':'');

 if(partialRefresh&&!completeCovered){
 const el=$('review-count-note');
 el.innerHTML=el.innerHTML.replaceAll('today’s total','the retained sample').replaceAll('today’s capture','the last verified capture').replaceAll('Duplicate copy absent today','Duplicate copy absent in the last verified capture').replaceAll('Today: ','Retained sample: ');
 el.innerHTML=el.innerHTML.replace(listed+' listed reviews · '+n+' unique reviews analysed',(Number.isInteger(writtenCount)?writtenCount+' source-listed written reviews'+countDate:n+' captured written reviews')+' · '+n+' unique reviews analysed');
 el.innerHTML=el.innerHTML.replace(listed+' listed − '+matchCount+' repeated entries = '+(listed-matchCount)+' unique listed reviews',listed+' reported records include '+matchCount+' known matching entries; newly reported, unread records have not been deduplicated');
 el.insertAdjacentHTML('beforeend','<p class="footnote"><strong>Partial coverage:</strong> '+esc(DATA.check.partial_coverage_note||DATA.check.freshness)+'</p>');
 }
 if(completeCovered)$('review-count-note').insertAdjacentHTML('beforeend','<p class="footnote">'+esc(DATA.check.partial_coverage_note)+'</p>');
 if(DATA.check.amazon_cached||DATA.check.amazon_live){
  const pool=total?DATA.check.overall:DATA.check.platforms[selected];
  const note=$('review-count-note'),pairs=note.innerHTML.match(/<details>[\s\S]*?<\/details>/)?.[0]||'';
  note.innerHTML='<h3>'+pool.written_count+' listed written reviews · '+n+' monitor texts analysed</h3><p>Listed count verified '+fmtDate(pool.last_verified)+'. '+esc(DATA.check.partial_coverage_note)+'</p>'+pairs.replace(/<p class="footnote">(?:Retained sample|Today):[\s\S]*?<\/p>/,'').replaceAll('in the last verified capture','at the last full ID check').replaceAll('Both copies observed; counted once','Historical matched pair').replaceAll('Duplicate copy absent today','Historical matched pair');
 }
 const rated=rows.filter(r=>Number.isInteger(r.stars)),unknown=n-rated.length;
 const high=rated.filter(r=>r.stars>=4).length,incentivized=rows.filter(r=>r.incentive).length,rewarded=rows.filter(r=>r.reward_label).length;
 const freshness=DATA.check.theme_note;
 const observedMean=rated.length?(Math.round(rated.reduce((sum,r)=>sum+r.stars,0)*100/rated.length)/100).toFixed(2):'Unavailable';
 const p=DATA.check.platforms[selected];
 const screenshot=selected==='Amazon.de'?DATA.check.amazon_screenshot:null;
 const displayMean=screenshot?screenshot.rating.toFixed(1):total?DATA.check.overall.rating.toFixed(2):p?.rating===null?'Unavailable':p?.rating?.toFixed(p.calculated?2:1)||'Unavailable';
 const metrics=[[total?(DATA.check.overall.current_available?(DATA.check.overall.estimated?'Estimated combined rating':'Combined rating') :DATA.check.overall.estimated?'Last verified combined estimate':'Last verified combined rating'):screenshot?'Amazon screenshot rating':p?.cached?'Last verified platform rating':p?.calculated?'Calculated platform average':'Platform rating',displayMean,displayMean==='Unavailable'?'':' / 5',total?DATA.check.overall.reason:screenshot?screenshot.rating_count+' global ratings · supplied '+fmtDate(screenshot.recorded_at.slice(0,10))+' · listing ID not visible':p?.rating===null?(p?.cached?'Last verified '+fmtDate(p.last_verified)+': no ratings. Current status unavailable.':'No ratings at last verified check'):p?.calculated?'Calculated from '+p.rating_count+' unique individual stars; '+(p.cached?'last verified ':'checked ')+fmtDate(p.last_verified||DATA.date)+'.':'Displayed score '+(p?.cached?'last verified ':'checked ')+fmtDate(p?.last_verified||DATA.date)],
 ['Total written reviews',writtenCount??'Unavailable','',n+' unique reviews analysed for themes'+(Number.isInteger(ratingCount)?' · '+ratingCount+' ratings':'')+countDate],
 ['Known ratings of 4–5 stars',rated.length?Math.round(high/rated.length*100)+'%':'Unavailable','',rated.length?high+' of '+rated.length+' known ratings'+(partialRefresh&&!completeCovered?' · verification dates vary; incomplete current coverage':' · verified '+fmtDate(DATA.date)):'No ratings'],
 ['Promotion / Vine',n?Math.round(incentivized/n*100)+'%':'Unavailable','',n?incentivized+' of '+n+' captured texts labelled; '+rewarded+' separate review-reward disclosures':'No written reviews']];
 const observation=reportedScore(DATA.check,selected);
 if(observation)metrics[0]=['Displayed platform rating',observation.rating.toFixed(1),' / 5',scoreCredit(observation)];
 $('overview').innerHTML=metrics.map(([l,v,s,note])=>`<article class="metric"><div class="metric-label">${l==='Combined rating'&&!total?'Platform rating':l}</div><div class="metric-value">${v==='Unavailable'?'<span class="unavailable-value">Unavailable</span>':v}<small>${s}</small></div><div class="metric-note">${note}</div></article>`).join('');
 const changes=dailyChanges(DATA,$('platform').value);
 renderChanges(changes,selected);
 renderTrend();
 $('theme-base').textContent=`${n} monitor reviews analysed across collection dates. ${freshness}`+(DATA.check.theme_comparison_available===false?'':'');
 for(const sentiment of ['positive','negative']){
  let themes=DATA.themes.filter(t=>t.sentiment===sentiment).map(t=>({...t,rows:rows.filter(r=>r[sentiment].includes(t.key))})).filter(t=>t.rows.length).sort((a,b)=>b.rows.length-a.rows.length);
  themes=themes.filter((t,i)=>i<3||t.rows.length===themes[2]?.rows.length);
  $(sentiment).innerHTML=themes.length?themes.map(t=>{
   const count=t.rows.length,p=t.rows.filter(r=>r.platform==='Philips.de').length,a=t.rows.filter(r=>r.platform==='Amazon.de').length,b=t.rows.filter(r=>r.platform==='bol.com').length;
   const q=t.quote,qr=q&&t.rows.find(r=>r.reviewer===q.reviewer);
   return `<article class="theme ${sentiment}"><button data-theme="${esc(t.key)}" data-sentiment="${sentiment}" aria-label="See ${count} reviews mentioning ${esc(t.label)}"><div class="theme-title"><span>${esc(t.label)}</span><span class="theme-count">${count}<small> / ${n} ↗</small></span></div><div class="bar"><i style="width:${count/n*100}%"></i></div><div class="breakdown">${p} Philips · ${a} Amazon · ${b} bol · ${Math.round(count/n*100)}% of selected reviews<br>${mentionNote(t)}</div></button>${qr?`<div class="quote"><blockquote>“${esc(q.text)}”</blockquote><div class="translation">English: ${esc(q.english)}</div><div class="attribution">${esc(qr.reviewer)} · ${starLabel(qr)} · ${fmtDate(qr.date)} · ${qr.reviewed_sku}<br>${esc([qr.incentive,qr.purchase_label,qr.reward_label].filter(Boolean).join(' · ')||'Incentive not labelled')} · <a href="${source(qr)}" target="_blank" rel="noopener">${qr.platform} source ↗</a></div></div>`:`<div class="quote"><div class="translation">See the coded review list and original source.</div></div>`}</article>`;
  }).join(''):'<div class="empty">No written reviews available for theme analysis.</div>';
 }

}
$('platform-cards').innerHTML=[
 {name:'Amazon.de',sku:'SCD871/26',sourceKey:'amazon',poolKey:'Amazon.de'},
 {name:'Amazon.de',sku:'SCD861/26',sourceKey:'amazon861',poolKey:'Amazon.de:SCD861/26'},
 {name:'Philips.de'},{name:'bol.com'}
].map(({name,sku,sourceKey,poolKey})=>{
 let p=DATA.check.platforms[name],url=name==='Philips.de'?philips('SCD871/26'):DATA.sources.bol861;
 if(sku){
  const listing=DATA.check.sources_checked[sourceKey],pool=DATA.ratingHistory[DATA.date]?.[poolKey];
  const reviews=DATA.reviews.filter(r=>r.platform==='Amazon.de'&&r.pool_id===pool?.scope);
  const comparison=dailyChanges(DATA,'Amazon.de').groups.find(g=>g.name===poolKey);
  const priorDate=DATA.check.last_successful_comparison_date,priorListing=DATA.ratingHistory[priorDate]?.[poolKey];
  const priorCount=DATA.check_history?.[priorDate]?.sources_checked?.[sourceKey]?.count??priorListing?.listing_rating_count??null;
  const change=Number.isInteger(priorCount)&&Number.isInteger(listing?.count)?listing.count-priorCount:null;
  const note=completeCovered?(change!==null?(change>0?'+':'')+change+' listed reviews versus '+fmtDate(priorDate)+'. Net count change includes first-observed and absent records.':'Current SKU stars are complete; previous weekday listing comparison unavailable.'):listing?.rating_sample_count?'Review stars describe the captured written sample; total rating counts cannot be assigned by SKU.':listing?.cached?'No current review-count comparison available.':comparison?.coverageBackfill?'Newly tracked listing. Earlier reviews added to coverage; no previous weekday comparison.':comparison?.net!==null&&comparison?.net!==undefined?(comparison.net>0?'+':'')+comparison.net+' ratings since '+fmtDate(previousWeekday(DATA.date))+'. Incentive and purchase labels are retained for each review.':change!==null?(change>0?'+':'')+change+' listing reviews since last verified '+fmtDate(priorDate)+'. Incentive and purchase labels are retained for each review.':'Previous weekday comparison unavailable.';
  p={rating:listing?.rating??null,calculated:listing?.calculated,rating_count:listing&&Object.hasOwn(listing,'rating_count')?listing.rating_count:listing?.count??null,written_count:listing?.written_count??listing?.count??reviews.length,readable_today:listing?.readable_today??reviews.filter(r=>r.text_last_verified===DATA.date).length,cached:listing?.cached,last_verified:listing?.last_verified,note:listing?.shared_count?listing.status+' '+note:listing?.cached?'Unavailable today. Retained '+fmtDate(listing.last_verified)+' score/count; '+note:note+' '+(pool?.duplicate_records?.length?pool.duplicate_records.length+' copied cross-listing texts excluded from combined analysis.':'')};url=listing?.url||DATA.sources[sourceKey];
 }
 const rating=p.rating?.toFixed(p.calculated?2:1)||'Unrated';
 return '<article class="platform-card"'+(sku?' data-sku="'+sku+'"':'')+'><div class="platform-top"><div><h3>'+name+'</h3>'+(sku?'<div class="platform-sku">'+sku+'</div>':'')+'</div><span class="badge">'+(p.observed?'OBSERVED ':p.cached?'CACHED ':'CHECKED ')+esc(fmtDate(p.last_verified||DATA.date))+'</span></div><div class="platform-score">'+rating+(p.rating?'<small> / 5'+(p.calculated?' · calculated':'')+'</small>':'')+'</div><p>'+(sku?p.written_count+' known review stars; total ratings by SKU unavailable':(p.rating_count??'Unavailable')+(p.count_verified===false?' observed ratings (unreconciled)':' ratings'))+' · '+(p.written_count??'Unavailable')+' written reviews · '+p.readable_today+(p.cached&&p.readable_today?' read from cached page':' read today')+'</p><div class="platform-bottom"><span>'+esc(p.note)+'</span><a href="'+url+'" target="_blank" rel="noopener" aria-label="View '+name+(sku?' '+sku:'')+' source">View source</a></div></article>';
}).join('');
if(DATA.check.amazon_live||DATA.check.amazon_cached){
 const platformNames=['Amazon.de','bol.com','Philips.de'];
 const rows=platformNames.map(name=>{
  const p=DATA.check.platforms[name];
  const observation=reportedScore(DATA.check,name);
  const score=observation?observation.rating.toFixed(1)+'/5<small>'+scoreCredit(observation)+'</small>':Number.isFinite(p.rating)?p.rating.toFixed(1)+'/5':'Unavailable';
  return '<tr><th scope="row">'+esc(name)+'<small>Counts · '+fmtDate(p.last_verified)+(p.cached?' · cached':' · verified')+'</small></th><td>'+score+'</td><td>'+(p.rating_count??'Unavailable')+'</td><td>'+(p.written_count??'Unavailable')+'</td></tr>';
 }).join('');
 const bolStars=DATA.ratingHistory[DATA.date]?.['bol.com']?.reported_star_counts;
 const bolNote=bolStars?'<p class="footnote">bol.com review counts by star · '+[5,4,3,2,1].map(star=>star+'★ '+bolStars[star]).join(' · ')+'</p>':'';
 $('platform-cards').insertAdjacentHTML('beforebegin','<div class="table-scroll"><table aria-label="Storefront scores, ratings and written reviews"><thead><tr><th>Storefront</th><th>Displayed score</th><th>Ratings</th><th>Written reviews</th></tr></thead><tbody>'+rows+'</tbody><tfoot><tr><th scope="row">Total · '+fmtDate(DATA.check.overall.last_verified||DATA.date)+'</th><td>—</td><td>'+(DATA.check.overall.rating_count??'Unavailable')+'</td><td><strong>'+(DATA.check.overall.written_count??'Unavailable')+'</strong></td></tr></tfoot></table></div>'+bolNote+'<p class="footnote">Each shared pool is counted once. The Amazon SKU cards below use the individually labelled written reviews.</p>');
}else if(DATA.check.amazon_screenshot){
 const observation=DATA.check.amazon_screenshot;
 const shares=[5,4,3,2,1].map(s=>s+'★ '+observation.percent_by_star[s]+'%').join(' · ');
 $('platform-cards').insertAdjacentHTML('beforebegin','<aside class="notice"><div><strong>Amazon.de · '+observation.rating.toFixed(1)+'/5 from '+observation.rating_count+' global ratings</strong><p>'+shares+'</p><p>User screenshot received '+fmtDate(observation.recorded_at.slice(0,10))+'. The listing ID and written-review count are outside the crop. The two SKU cards use written reviews last verified on 20 November.</p></div></aside>');
}
$('coverage-body').innerHTML=['SCD861/26','SCD863/26','SCD871/26'].map(sku=>{
 const a=sku==='SCD861/26'?DATA.check.sources_checked.amazon861:sku==='SCD871/26'?DATA.check.sources_checked.amazon:null;
 const p=DATA.check.sources_checked['philips'+sku.slice(3,6)];
 return '<tr><td>'+sku+'<small>Non-connected video monitor</small></td><td>'+(a?'<a href="'+a.url+'" target="_blank" rel="noopener">'+a.rating.toFixed(a.calculated?2:1)+' / 5'+(a.calculated?' calculated':'')+'</a><small>'+a.count+' captured written reviews · '+(a.cached?'last verified ':'checked ')+fmtDate(a.last_verified||DATA.date)+'</small>':'<span class="unverified">Not verified</span>')+'</td><td><a href="'+philips(sku)+'" target="_blank" rel="noopener">' + p.rating.toFixed(1) + ' / 5</a><small>'+p.count+' on this page ('+fmtDate(p.last_verified||DATA.date)+'); shared pool '+(DATA.check.platforms['Philips.de'].count_verified===false?'count unreconciled ('+[...new Set([DATA.check.sources_checked.philips861.count,DATA.check.sources_checked.philips863.count,DATA.check.sources_checked.philips871.count])].join(' / ')+')':DATA.check.platforms['Philips.de'].rating_count)+'. Counted once. Retained Philips texts identify SCD871.</small></td><td>'+(sku==='SCD863/26'?'<span class="unverified">Not verified</span>':'<a href="'+(sku==='SCD861/26'?DATA.sources.bol861:DATA.sources.bol871)+'" target="_blank" rel="noopener">'+(DATA.check.sources_checked[sku==='SCD861/26'?'bol861':'bol871'].count?DATA.check.sources_checked[sku==='SCD861/26'?'bol861':'bol871'].rating.toFixed(1)+'/5 · '+DATA.check.sources_checked[sku==='SCD861/26'?'bol861':'bol871'].count+' shared reviews across both listings':'No reviews at last check')+'</a><small>'+fmtDate(DATA.check.sources_checked[sku==='SCD861/26'?'bol861':'bol871'].last_verified)+(DATA.check.sources_checked[sku==='SCD861/26'?'bol861':'bol871'].cached?' · current status unavailable':' · checked today')+'</small>')+'</td></tr>';
}).join('');
$('sources').innerHTML=[['Amazon · SCD871',DATA.sources.amazon],['Amazon · SCD861',DATA.sources.amazon861],...['SCD861/26','SCD863/26','SCD871/26'].map(s=>['Philips · '+s,philips(s)]),['bol · SCD861',DATA.sources.bol861],['bol · SCD871',DATA.sources.bol871]].map(([label,url])=>'<a href="'+url+'" target="_blank" rel="noopener">'+label+' ↗</a>').join('');
$('platform').addEventListener('change',render);
$('trend-range').addEventListener('change',renderTrend);
$('star-trend-mode').addEventListener('change',renderTrend);
$('trend-legend').addEventListener('click',event=>{const b=event.target.closest('button[data-trend-star]');if(!b)return;const star=Number(b.dataset.trendStar);hiddenTrendStars.has(star)?hiddenTrendStars.delete(star):hiddenTrendStars.add(star);renderTrend();});
$('themes').addEventListener('click',e=>{const b=e.target.closest('button[data-theme]');if(!b)return;const rows=filtered().filter(r=>r[b.dataset.sentiment].includes(b.dataset.theme));const theme=DATA.themes.find(t=>t.key===b.dataset.theme);$('dialog-title').textContent=theme.label;$('dialog-description').textContent=`${rows.length} of ${filtered().length} selected reviews mention this theme. Each review is counted once. ${DATA.reviews.length} retained texts. ${(completeCovered||DATA.check.status==='verified_all_seven_listings')?'Current identities and stars verified today; text verification dates are shown per review.':'Partial refresh; current stars and review coverage are incomplete.'} Newly observed means first captured since the stated comparison check; posting dates can be earlier. Verification dates appear below.`;$('dialog-reviews').innerHTML=rows.sort((a,b)=>b.date.localeCompare(a.date)).map(r=>`<div class="evidence-row"><div><strong>${esc(r.reviewer)} · ${starLabel(r)}</strong><small>${fmtDate(r.date)} · ${r.platform} · ${r.reviewed_sku}</small>${r.listing_sku?`<small>Listing: ${esc(r.listing_sku)}${r.coverage_backfill?" · recovered "+fmtDate(r.coverage_backfill_date||r.first_seen||"2026-10-13"):""}</small>`:""}<small>${esc([r.incentive,r.purchase_label,r.reward_label].filter(Boolean).join(' · ')||'Incentive not labelled')}</small><small>Text last verified ${fmtDate(r.text_last_verified||'2026-10-09')}; stars ${r.stars_last_verified?'last verified '+fmtDate(r.stars_last_verified):'unavailable'}</small>${(DATA.excerpts?.[r.key]||DATA.excerpts?.[r.reviewer])?.[b.dataset.theme]?`<blockquote class="evidence-quote">“${esc((DATA.excerpts[r.key]||DATA.excerpts[r.reviewer])[b.dataset.theme])}”</blockquote><span class="excerpt-label">${r.original_language==='English'?'Original English · short excerpt':'English translation · short excerpt'}</span>${r.qualifications?.[b.dataset.theme]?`<p class="footnote">${esc(r.qualifications[b.dataset.theme])}</p>`:''} `:`<p class="quote-unavailable">Quotation unavailable for this review.</p><span class="excerpt-label">Theme recorded in the earlier review snapshot.</span>`}</div><a href="${source(r)}" target="_blank" rel="noopener">Original source ↗</a></div>`).join('');$('evidence').showModal()});
$('close-dialog').addEventListener('click',()=>$('evidence').close());
$('evidence').addEventListener('click',e=>{if(e.target===$('evidence')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close()}});


$('update-notice').textContent=fmtDate(DATA.date)+': '+DATA.check.comparison_scope+' '+(DATA.check.overall.current_available?(DATA.check.overall.estimated?'Estimated combined mean ':'Combined mean '):'Last verified combined mean ('+fmtDate(DATA.check.overall.last_verified||DATA.check.last_complete_date)+'): ')+DATA.check.overall.rating.toFixed(2)+'/5. '+DATA.check.new_content;
$('method-scope').innerHTML='<b>Scope.</b> German and Dutch storefronts below. '+['B0HBRDDJWG','B0HBRLCWQ6'].map((pool,i)=>{const rows=DATA.reviews.filter(r=>r.pool_id===pool);const countries=Object.entries(rows.reduce((a,r)=>(a[r.country||'Unknown']=(a[r.country||'Unknown']||0)+1,a),{})).map(([country,n])=>n+' '+country).join(', ');return 'Amazon SCD'+(i?'861':'871')+': '+rows.length+' unique texts analysed ('+esc(countries)+').';}).join(' ')+' Philips: '+(DATA.check.platforms['Philips.de'].written_count??'current written count unavailable')+' in the shared pool; '+DATA.reviews.filter(r=>r.platform==='Philips.de').length+' retained texts have verified SCD871 labels. bol shared pool (counted once): '+DATA.check.platforms['bol.com'].rating_count+' ratings across both verified listings.';
$('method-score').innerHTML='<b>Overall score.</b> '+esc(DATA.check.overall.reason)+' Amazon’s '+(DATA.check.platforms['Amazon.de'].cached?'last verified ('+fmtDate(DATA.check.platforms['Amazon.de'].last_verified)+') ':'')+'platform score is '+DATA.check.platforms['Amazon.de'].rating.toFixed(2)+'/5; Amazon displayed a shared '+DATA.check.sources_checked.amazon.shared_rating+'/5 from '+DATA.check.sources_checked.amazon.shared_count+' ratings; '+DATA.check.platforms['Amazon.de'].written_count+(retainedSample?' written reviews were reported at that check. SKU cards show':' written reviews are currently reported. SKU cards show')+' calculated means from explicitly variant-labelled readable texts. Platform scores can use different weighting from an arithmetic mean. '+DATA.reviews.filter(r=>r.incentive).length+' of '+DATA.reviews.length+' reviews are promotional/Vine; '+DATA.reviews.filter(r=>r.purchase_label==='Verified Purchase').length+' are labelled Verified Purchase; '+DATA.reviews.filter(r=>r.reward_label).length+' of those disclose bol Select-point rewards. Purchase labels and review rewards are separate from free-product/Vine evidence.';
$('method-freshness').innerHTML='<b>Freshness.</b> '+(DATA.check.amazon_live?'Amazon checked '+DATA.check.checked_at_hong_kong.slice(0,16).replace('T',' ')+' HKT. Philips checked ':'Collected ')+esc((DATA.check.check_time_by_platform?.Philips||DATA.check.checked_at_hong_kong).slice(0,19).replace('T',' '))+' HKT. '+esc(DATA.check.comparison_scope)+' Newly observed is a change in captured IDs, not proof of reviews posted during the last day. Earlier counts are never inferred from posting dates. '+esc(DATA.check.identity_audit?.text_edits||'')+' Research starts at 09:00 Asia/Hong_Kong Monday–Friday while this computer and Codex are running. Friday connects to Monday; weekend review texts remain included.';

document.querySelectorAll('nav a').forEach(a=>a.addEventListener('click',()=>{document.querySelectorAll('nav a').forEach(x=>x.classList.remove('active'));a.classList.add('active')}));
render();






