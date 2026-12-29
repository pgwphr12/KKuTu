/* Separate lobby music supplied by the server. Uses a browser preference, not personal uploads. */
(function(){
    'use strict';
    var preference='kkutu_server_lobby_bgm_v1';
    var selected='';
    try{selected=localStorage.getItem(preference)||'';}catch(e){}
    var draft=selected;
    var tracks=[],readySound=null,readyUrl='',pendingUrl='',pendingAudio=null,failedUrl='',generation=0;
    var requestPending=false,lastRefresh=0,lastStatus='';
    function custom(){return typeof kkutuIsCustomSoundPack==='function' && kkutuIsCustomSoundPack();}
    function uiCustom(){
        var value=$('#sound-pack').val();
        return value ? value==='custom' : custom();
    }
    function currentLobby(){return typeof $data!=='undefined'&&$data.bgm&&$data.bgm.key==='lobby';}
    function selectedTrack(){return tracks.find(function(track){return track.id===selected;});}
    function restartLobby(){if(currentLobby()&&!custom())playBGM('lobby');}
    function disposePending(){
        if(pendingAudio){
            pendingAudio.pause();
            pendingAudio.removeAttribute('src');
            pendingAudio.load();
        }
        pendingAudio=null;pendingUrl='';
    }
    function status(text){
        if(text===lastStatus)return;
        lastStatus=text;
        $('#server-lobby-bgm-status').text(text);
    }
    function render(){
        var $select=$('#server-lobby-bgm');
        if(!$select.length)return;
        var available=tracks.length>0,chosen=selectedTrack(),draftTrack=tracks.find(function(track){return track.id===draft;});
        // Only replace the options when the list has actually changed.
        var signature=JSON.stringify(tracks.map(function(t){return [t.id,t.name];}))+'|'+draft;
        if($select.data('tracksSignature')!==signature){
            $select.empty().append($('<option>').val('').text('기본'));
            tracks.forEach(function(t){$select.append($('<option>').val(t.id).text(t.name));});
            if(draft&&!draftTrack)$select.append($('<option>').val(draft).text('삭제된 음원 · 기본 사용'));
            $select.val(draft);
            $select.data('tracksSignature',signature);
        }
        var disabled=uiCustom()||(!available&&!draft);
        $select.prop('disabled',disabled);
        $('#server-lobby-bgm-row').toggleClass('is-disabled',disabled);
        if(uiCustom())status('커스텀 사운드팩에서는 사용하지 않습니다.');
        else if(draft!==selected)status('적용을 누르면 로비 BGM이 변경됩니다.');
        else if(!available)status('서버에 등록된 로비 BGM이 없습니다.');
        else if(selected&&!chosen)status('선택한 음원이 없어 기본 BGM을 사용합니다.');
        else if(chosen&&failedUrl===chosen.url)status('음원을 재생할 수 없어 기본 BGM을 사용합니다.');
        else if(pendingUrl)status('로비 BGM 불러오는 중…');
        else status('게임 음악과 효과음은 선택한 사운드팩을 사용합니다.');
    }
    function makeSound(audio){
        return {
            audio:audio,
            start:function(){
                audio.volume=kkutuSoundVolume(!!this._kkutuLoop);
                var result=audio.play();
                if(result&&result.catch)result.catch(function(){});
            },
            stop:function(){audio.pause();try{audio.currentTime=0;}catch(e){}}
        };
    }
    function prepare(){
        var track=selectedTrack();
        if(custom()){render();return;}
        var url=track&&track.url||'';
        if(url===readyUrl && readySound){render();return;}
        if(url===pendingUrl && pendingAudio){render();return;}
        if(url===failedUrl&&url){render();return;}
        var wasUsing=readySound && currentLobby() && $data.bgm===readySound;
        generation++;
        disposePending();
        if(!url){
            readySound=null;readyUrl='';failedUrl='';
            if(wasUsing)restartLobby();
            render();
            return;
        }
        var token=generation,audio=new Audio();
        pendingAudio=audio;pendingUrl=url;
        audio.preload='auto';
        var timeout=setTimeout(failed,12000);
        function clean(){
            clearTimeout(timeout);
            audio.removeEventListener('canplay',loaded);
            audio.removeEventListener('error',failed);
        }
        function loaded(){
            clean();
            if(token!==generation)return;
            pendingAudio=null;pendingUrl='';failedUrl='';
            readySound=makeSound(audio);readyUrl=url;
            audio.addEventListener('error',function(){
                if(readySound&&readySound.audio===audio){
                    var wasPlaying=currentLobby()&&$data.bgm===readySound;
                    failedUrl=url;readySound=null;readyUrl='';
                    if(wasPlaying)restartLobby();
                    render();
                }
            },{once:true});
            if(!custom())restartLobby();
            render();
        }
        function failed(){
            clean();
            if(token!==generation)return;
            disposePending();failedUrl=url;readySound=null;readyUrl='';
            if(currentLobby())restartLobby();
            render();
        }
        audio.addEventListener('canplay',loaded,{once:true});
        audio.addEventListener('error',failed,{once:true});
        audio.src=url;audio.load();render();
    }
    window.kkutuServerLobbySound=function(){
        var track=selectedTrack();
        if(custom()||!track||!readySound||track.url!==readyUrl)return null;
        return readySound;
    };
    window.kkutuServerLobbyAvailability=function(){render();if(!custom())prepare();};
    function refresh(){
        if(requestPending)return;
        requestPending=true;lastRefresh=Date.now();
        $.ajax({url:'/lobby-bgms',dataType:'json',cache:false,timeout:5000})
            .done(function(list){
                if(!Array.isArray(list))return;
                tracks=list.filter(function(t){return t&&typeof t.id==='string'&&typeof t.name==='string'&&typeof t.url==='string'&&t.url.indexOf('/media/lobby-bgm/')===0;});
                prepare();render();
            })
            .fail(function(){render();if(!custom())status('서버 로비 BGM 목록을 확인하지 못했습니다.');})
            .always(function(){requestPending=false;});
    }
    // Commit only when the game settings' Apply button calls this function.
    if(typeof kkutuApplySoundPreferencesFromUI==='function'){
        var originalApply=kkutuApplySoundPreferencesFromUI;
        kkutuApplySoundPreferencesFromUI=function(){
            if(!uiCustom() && draft!==selected){
                selected=draft;failedUrl='';
                try{localStorage.setItem(preference,selected);}catch(e){}
            }
            var result=originalApply.apply(this,arguments);
            prepare();render();
            return result;
        };
    }
    $(function(){
        $('#server-lobby-bgm').on('change',function(){
            if(uiCustom())return;
            draft=this.value;
            render();
        });
        $('#sound-pack').on('change',function(){render();refresh();});
        $('#SettingBtn').on('click',function(){
            draft=selected;render();refresh();
        });
        render();refresh();
        _setInterval(function(){
            if($('#SettingDiag').is(':visible')||currentLobby()){
                if(Date.now()-lastRefresh>=5000)refresh();
            }
        },5000);
    });
})();
