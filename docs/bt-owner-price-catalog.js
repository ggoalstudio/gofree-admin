// Shared by the owner preview and the signed-in customer view. Never render user text as markup.
window.btPriceText=(q,lang)=>{
 const t=(ar,en)=>lang==='en'?en:ar;
 if(!q?.body)return {lines:[t('لا توجد قائمة أسعار منشورة حاليًا.','No price list is currently published.')],offers:new Map()};
 const b=q.body, lines=[t('التفعيل والتجديد يدويان بموافقة المالك. لا تحصيل تلقائي.','Activation and renewal are manual, with owner approval. No automatic charge.')];
 const terms=t(b.termsAr,b.termsEn),promo=t(b.offerAr,b.offerEn);
 if(promo)lines.push(promo);
 if(terms)lines.push(t('شروط التجديد • ','Renewal terms • ')+terms);
 const amounts=k=>{
  if(b[k]==null||b[k]==='')return t('بطلب عرض سعر','Request a quote');
  const pct=Number(b[k+'Discount']||0);
  const rate=q.net[k]+' '+b.currency;
  return pct?rate+' ('+t('خصم ','Discount ')+pct+'% · '+t('قبل الخصم ','was ')+b[k]+' '+b.currency+')':rate;
 };
 const period={monthly:t('شهري','Monthly'),quarterly:t('كل ثلاثة أشهر','Quarterly'),yearly:t('سنوي','Annual'),once:t('مرة واحدة','One-time')};
 const offers=new Map(),unset=t('غير محدد','Unset');
 const intro=lines.slice();
 for(const [key,label] of [['trial',t('التجربة','Trial')],['professional',t('الاحترافي','Professional')],['business','Business']]){
  const p=q.plans.find(x=>x.edition===key),body=['',label];
  if(!p?.enabled){lines.push(...body,t('غير متاح للتفعيل','Unavailable for activation'));continue}
  body.push(key==='trial'&&!b.trial?t('مجانًا','Free'):amounts(key)+(key!=='trial'&&b.period?' · '+period[b.period]:''));
  body.push(p.days==null?t('تُحدّد المدة عند التفعيل','Duration set at activation'):t('المدة بالأيام ','Duration in days ')+p.days);
  body.push([t('الأجهزة','Devices')+' '+p.devices,t('المستخدمون','Users')+' '+(p.users??unset),t('التخزين (MiB)','Storage (MiB)')+' '+(p.storage??unset),t('العمليات اليومية','Daily operations')+' '+(p.ops??unset)].join(' · '));
  if(key==='business')body.push(t('الجهاز الإضافي بموافقة المالك لمرة واحدة','Extra device with owner approval, one-time fee')+' · '+amounts('extra'));
  lines.push(...body);offers.set(key,{label,body});
 }
 lines.push('',t('تكاليف خدماتك السحابية مستقلة وتظل بياناتك ملكك.','Cloud costs are separate. Your data stays yours.'));
 return {lines,offers,intro};
};
window.btShowPublishedPrices=async(host,readCatalog,lang)=>{
 host.replaceChildren();
 const result=await readCatalog();
 const text=document.createElement('div');text.className='bt-published';
 text.textContent=window.btPriceText(result,lang).lines.join('\n');
 host.replaceChildren(text);
};
