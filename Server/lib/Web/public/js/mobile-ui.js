// Mobile-only navigation. Existing buttons keep their game handlers.
(function(){
    'use strict';
    const root = document.documentElement;
    const labels = {
        NewRoomBtn:'방 만들기', QuickRoomBtn:'빠른 입장', SettingBtn:'설정',
        CommunityBtn:'커뮤니티', SpectateBtn:'관전', SetRoomBtn:'방 설정',
        DictionaryBtn:'사전', InviteBtn:'초대', PracticeBtn:'연습',
        ReadyBtn:'준비', StartBtn:'시작', ExitBtn:'나가기', ReplayBtn:'리플레이',
        LeaderboardBtn:'랭킹'
    };
    const el = id => document.getElementById(id);
    let phase, panel = '';
    let observer;
    function refreshInput(){
        const playing = phase === 'for-gaming';
        const answer = playing && panel !== 'chat' && !$data._spectate && !$data._replay;
        const ready = playing && ($stage.game.here.is(':visible') || $data._relay);
        root.classList.toggle('draft-mode', answer);
        root.classList.toggle('my-turn', !!ready);
        el('game-input').placeholder = ready ? '내 차례 · 답을 입력하세요' : '답을 미리 입력하세요';
        el('ChatBtn').textContent = answer ? '제출' : '전송';
        el('ChatBtn').disabled = answer && !ready;
        el('MobileChat').setAttribute('aria-pressed', String(panel === 'chat'));
    }
    function show(name){
        panel = name === panel ? '' : name;
        root.dataset.panel = panel;
        el('MobileMore').setAttribute('aria-expanded',String(panel === 'more'));
        el('MobileUsers').setAttribute('aria-pressed',String(panel === 'users'));
        refreshInput();
    }
    function initMessages(){
        const chat = el('Chat');
        const scrollChat = () => { chat.scrollTop = chat.scrollHeight; };
        new MutationObserver(scrollChat).observe(chat,{childList:true});
        el('MobileChat').addEventListener('click',scrollChat);
        scrollChat();

        const history = document.querySelector('.GameBox .history');
        const definition = document.createElement('div');
        definition.className = 'mobile-definition';
        definition.hidden = true;
        history.after(definition);
        let selected = null;
        function displayMeaning(item){
            if(selected) selected.setAttribute('aria-expanded','false');
            selected = item;
            definition.replaceChildren();
            definition.hidden = !item;
            if(!item) return;
            item.setAttribute('aria-expanded','true');
            const meaning = item.querySelector('.history-mean');
            if(meaning && meaning.textContent.trim()) definition.append(meaning.cloneNode(true));
            else definition.textContent = '뜻풀이 정보가 없습니다.';
            definition.scrollTop = 0;
        }
        function updateHistory(){
            if(selected && !history.contains(selected)) displayMeaning(null);
            for(const item of history.querySelectorAll('.history-item:not([role])')){
                item.setAttribute('role','button');
                item.setAttribute('aria-expanded','false');
                item.tabIndex = 0;
            }
            history.scrollLeft = 0;
        }
        new MutationObserver(updateHistory).observe(history,{childList:true});
        history.addEventListener('p112-history-info-updated',event=>{
            if(event.target === selected) displayMeaning(selected);
        });
        function toggle(event){
            const item = event.target.closest('.history-item');
            if(!item) return;
            event.preventDefault();
            displayMeaning(item === selected ? null : item);
        }
        history.addEventListener('click',toggle);
        history.addEventListener('keydown',event=>{
            if(event.key === 'Enter' || event.key === ' ') toggle(event);
        });
        updateHistory();
    }

    function init(){
        initMessages();
        const dock = document.querySelector('.kkutu-menu');
        for(const [id,label] of Object.entries(labels)){
            const button = el(id);
            if(!button) continue;
            button.setAttribute('aria-label',label);
            button.dataset.label = label;
        }
        for(const [id,name] of [['MobileMore','more'],['MobileChat','chat'],['MobileUsers','users']]){
            el(id).addEventListener('click',function(){show(name)});
        }
        dock.addEventListener('click',function(event){
            if(panel === 'more' && event.target.closest('button[data-label]:not(#MobileMore,#MobileChat,#MobileUsers)')) show('');
        },true);
        document.addEventListener('pointerdown',function(event){
            if(panel === 'more' && !dock.contains(event.target)) show('');
        });
        document.addEventListener('keydown',function(event){
            if(event.key==='Escape' && panel) show('');
        });
        const field = el('game-input');
        el('Talk').before(field);
        field.setAttribute('aria-label','게임 답안');
        field.autocomplete = 'off';
        field.autocapitalize = 'off';
        field.spellcheck = false;
        observer = new MutationObserver(refreshInput);
        observer.observe($stage.game.here[0],{attributes:true,attributeFilter:['style']});
        const viewport = window.visualViewport;
        if(viewport){
            const resize = function(){
                root.style.setProperty('--screen-height',viewport.height+'px');
                root.style.setProperty('--screen-top',viewport.offsetTop+'px');
            };
            viewport.addEventListener('resize',resize);
            viewport.addEventListener('scroll',resize);
            resize();
        }
        root.classList.add('mobile-play');
    }
    window.kkutuMobileUI = function(next){
        if(!observer) init();
        if(next !== phase){
            phase = next;
            panel = '';
            root.dataset.panel = '';
            root.dataset.phase = phase;
            el('MobileMore').setAttribute('aria-expanded','false');
            el('MobileUsers').setAttribute('aria-pressed','false');
            if(phase !== 'for-gaming') el('game-input').value = '';
        }
        refreshInput();
    };
    window.kkutuMobileInput = function(){
        if(!observer || phase !== 'for-gaming')return null;
        const draft = root.classList.contains('draft-mode');
        return {draft, ready: !!($stage.game.here.is(':visible') || $data._relay)};
    };
}());

