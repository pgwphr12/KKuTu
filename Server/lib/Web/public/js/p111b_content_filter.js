/* ParkEolru P1.1.1b content filter — MIT-like standalone implementation.
 * Add extra prohibited words to TERMS, regular expressions to PATTERNS,
 * and benign compounds to ALLOWED.  Mask *only* the offending glyphs.
 * Runs in both Chrome and Node 22+. Never mutate the original game answer.
 */
(function(root, factory){
  var api=factory();
  if (typeof module === 'object' && module.exports) module.exports=api;
  if (root) root.ParkEolruContentFilter=api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function(){
  'use strict';
  var TERMS=[
    // Severe profanity and spelling variants
    '시발','씨발','씨팔','씨벌','씨바','씨빨','시벌','시팔','쉬발','쒸발','십발','씨발놈',
    '씹','씹새','씹새끼','씹할','씹팔','좆','좃','좇','죶','좆같','존나','졸라','존내',
    '지랄','지럴','지롤','염병','제기랄','젠장','씨댕','씨방','개같','개소리','개지랄',
    '병신','븅신','빙신','등신','쪼다','머저리','멍청','멍청이','바보','한심','찌질','찌질이',
    '닥쳐','닥치','꺼져','꺼지','미친','또라이','똘아이','돌아이','미친놈','미친년',
    '새끼','쉐끼','색히','새키','썌끼','쉑','쓰레기','잡놈','잡년','놈팽이',
    '쌍놈','쌍년','개자식','개새끼','개쉐끼','개색기','개색히','쓰레기같',
    '죽어버려','뒤져','뒤지','디져','디지','꺼지라고','닥치라고',
    // Family-targeted insults (ordinary mentions of relatives are NOT included)
    '느금마','느그엄마','느그애미','니엄마','니애미','니에미','니앰','니엠','늑음마',
    '니애비','니에비','느그아빠','니아빠','애미없','애비없','엄마없','아빠없',
    '애미뒤','애비뒤','엄마뒤','아빠뒤','느금','니미','니기미','니미럴',
    // Sexually explicit, abusive, or crude expressions
    '보지','자지','고추빨','섹스','섹드립','야동','포르노','딸딸이','딸치',
    '창녀','창놈','걸레년','걸레같','변태새끼','성희롱','강간해','강간범',
    // Derogatory, hostile, stigmatizing/slur forms; identity-neutral words excluded
    '찐따','왕따새끼','급식충','맘충','틀딱','틀니딱','한남충','한녀충',
    '김치녀','된장녀','폐급','관종새끼','지잡대','정병새끼',
    // English and romanized obscenities
    'fuck','fucking','fucker','shit','bullshit','bitch','bastard','motherfucker',
    'asshole','dumbass','retard','stfu','wtf','idiot','moron','pussy','slut','whore',
    // Korean typed while English keyboard is active
    'tlqkf','tldkf','qudtls','qudtin','whssk','wlffkf','wlfkf','rotoRl','rotoRl',
    // Initialisms and shortcuts
    'ㅅㅂ','ㅆㅂ','ㅂㅅ','ㅄ','ㅈㄹ','ㅈㄴ','ㄲㅈ','ㄷㅊ','ㅁㅊ','ㄴㅇㅁ','ㄴㅇㅂ','ㅆㅂㄴ'
  ];
  // Minimize false positives for established neutral compounds (not insulting context).
  var ALLOWED=[/시발점/g,/시발지점/g,/시발역/g,/새끼손가락/g,/새끼발가락/g,
    /새끼고양이/g,/새끼강아지/g,/새끼동물/g,/병신년(도)?/g, /보지마(?!라)/g];
  // Variant patterns are applied to the punctuation-stripped, NFC-normalized text.
  var PATTERNS=[
    /(?:시|씨|쒸|쉬|쒸)이*(?:바|발|빨|벌|팔|펄|뻘)/g,
    /(?:병|븅|빙)신/g,/느+금마?/g,/(?:새|섀|쌔|썌)(?:기|끼|키)/g,
    /(?:ㅅ|ㅆ)ㅂ/g,/ㅂㅅ/g,/ㅈㄹ/g,/ㅁㅊ/g,/(?:개|씹)새(?:끼|키)/g
  ];
  // Do not redact ordinary punctuation inserted inside offensive words.
  var IGNORABLE=/[\s\p{P}\p{S}\p{Cf}\p{Nd}]/u;
  var LETTER=/[a-z]/i;
  var HANGUL=/[가-힣ㄱ-ㅎㅏ-ㅣ]/;
  var L='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  var V='ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
  var T=' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
  function composeJamo(chars){
    var result=[];
    for(var i=0;i<chars.length;i++){
      var lead=L.indexOf(chars[i].c), vow=i+1<chars.length ? V.indexOf(chars[i+1].c) : -1;
      if(lead>=0 && vow>=0){
        var fin=0, last=i+1;
        if(i+2<chars.length){
          var possible=T.indexOf(chars[i+2].c);
          var followedByVowel=i+3<chars.length && V.indexOf(chars[i+3].c)>=0;
          if(possible>0 && !followedByVowel){fin=possible;last=i+2;}
        }
        result.push({c:String.fromCharCode(0xAC00+((lead*21+vow)*28+fin)),indices:chars.slice(i,last+1).flatMap(x=>x.indices)});
        i=last;
      }else result.push(chars[i]);
    }
    return result;
  }
  function build(text){
    var orig=Array.from(text), items=[];
    for(var i=0;i<orig.length;i++){
      var normalized=orig[i].normalize('NFC').toLowerCase();
      for(var c of normalized){ if(!IGNORABLE.test(c))items.push({c:c,indices:[i]}); }
    }
    return {orig:orig,entries:composeJamo(items)};
  }
  function spans(entries, expression, out){
    var compact=entries.map(x=>x.c).join('');
    expression.lastIndex=0;
    var match;
    while((match=expression.exec(compact))){
      if(!match[0]){expression.lastIndex++;continue;}
      // All English-only terms require Latin token boundaries.
      if(/^[a-z]+$/i.test(match[0])){
        var before=compact[match.index-1], after=compact[match.index+match[0].length];
        if((before && LETTER.test(before))||(after && LETTER.test(after)))continue;
      }
      for(var j=match.index;j<match.index+match[0].length;j++)out.add(j);
    }
  }
  function mask(value, wholeWord){
    if(value==null)return '';
    var str=String(value);
    if(!str)return str;
    var parsed=build(str), chars=parsed.entries, orig=parsed.orig;
    if(!chars.length)return str;
    var hits=new Set(), ignored=new Set(), s=chars.map(x=>x.c).join('');
    for(var a=0;a<ALLOWED.length;a++)spans(chars,ALLOWED[a],ignored);
    for(var i=0;i<TERMS.length;i++){
      var term=TERMS[i].toLowerCase(), re=new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g');
      if(!wholeWord || s===term)spans(chars,re,hits);
    }
    for(var k=0;k<PATTERNS.length;k++){
      if(!wholeWord)spans(chars,PATTERNS[k],hits);
      else if(new RegExp('^(?:'+PATTERNS[k].source+')$').test(s))spans(chars,PATTERNS[k],hits);
    }
    var indices=new Set();
    // Standalone ㅗ is used as an insulting gesture. Normal Hangul syllables
    // such as 고/소 are unaffected. Include canonical and halfwidth jamo forms.
    orig.forEach(function(c,i){
      if(c.normalize('NFKC')==='\u1169')indices.add(i);
    });
    hits.forEach(function(j){if(!ignored.has(j))chars[j].indices.forEach(x=>indices.add(x));});
    indices.forEach(function(j){if(!IGNORABLE.test(orig[j]))orig[j]='*';});
    return orig.join('');
  }
  var api={mask:mask, maskWord:function(value){return mask(value,true);}, version:'p114-20261219-word', terms:TERMS};
  // Integrated gateway may use a remote game script defining its own badWords().
  // In that case, install the same filter after the page's synchronous scripts load.
  if(typeof window!=='undefined' && window.addEventListener){
    window.addEventListener('DOMContentLoaded',function(){
      if(typeof window.badWords==='function') {
        var displayMask = window.badWords;
        window.badWords = function(value){ return displayMask(value); };
      }
    },{once:true});
  }
  return api;
});
