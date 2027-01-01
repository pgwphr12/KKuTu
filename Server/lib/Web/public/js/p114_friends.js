/* Friends, persistent request inbox, and room invitations. */
(function(window){
    'use strict';
    var selectedTab='friends',knownIncoming=new Set(),pendingInvites=[],notifications=[];
    function playerData(){return typeof $data!=='undefined'?$data:{};}
    function getLocal(id){return (playerData().users||{})[id];}
    function request(type,payload){
        var d=playerData();
        if((!d.guest||type==='communityList'||type==='communityRead')&&typeof ws!=='undefined'&&ws&&ws.readyState===1)send(type,payload||{},true);
    }
    function message(text){notice($('<span>').text(text).html());}
    function visibleName(id,fallback){
        var local=getLocal(id),profile=local&&local.profile;
        return badWords(profile?(profile.title||profile.name):fallback||id);
    }
    function button(label,handler,enabled){
        return $('<button>',{type:'button',text:label}).prop('disabled',enabled===false).on('click',function(e){
            e.stopPropagation();
            if(this.disabled)return;
            handler();
        });
    }
    function iconBadge(count){
        var $btn=$('#CommunityBtn'),$badge=$('#friend-request-badge');
        if(!$badge.length)$badge=$('<b>',{id:'friend-request-badge','aria-label':'읽지 않은 알림'}).appendTo($btn);
        $badge.text(count).toggle(count>0);
        $('#MobileMore').toggleClass('community-unread',count>0);
        $('#community-notice').text('알림이 '+count+'개 와 있습니다. 커뮤니티 버튼을 통해 알림을 확인해 주세요.')
            .toggle(count>0&&!playerData().place);
    }
    function updateBadge(){
        var count=notifications.filter(item=>item.unread).length;
        $('#friend-tab-notifications').text('알림'+(count?' ('+count+')':''));
        iconBadge(playerData().opts&&playerData().opts.noNotifications?0:count);
    }
    function renderNotifications(){
        var panel=$('#comm-notifications').empty(),ids={};
        if(!notifications.length)empty(panel,'받은 알림이 없습니다.');
        notifications.forEach(function(item){
            var comment=item.kind==='comment';
            var row=$('<div>').addClass('p114-friend-item');
            var heading=comment?badWords(item.author)+'님이 내 글에 댓글을 남겼습니다.':'전체 공지';
            var info=$('<div>').addClass('p114-friend-info').append(
                $('<strong>').text(heading),
                $('<div>').text(badWords(item.text)),
                $('<small>').text(new Date(item.at).toLocaleString('ko-KR')));
            if(comment)row.append($('<a>',{href:'/board/'+Number(item.postId),target:'_blank',rel:'noopener'}).append(info));
            else row.append(info);
            panel.append(row);
            if(item.unread){
                ids[item.kind]=Math.max(ids[item.kind]||0,item.id);
                item.unread=false;
            }
        });
        if(Object.keys(ids).length)request('communityRead',{ids:ids});
        updateBadge();
    }
    function receiveNotifications(data){
        if(data.type==='communityNotice'){
            if(!notifications.some(item=>item.kind==='notice'&&item.id===data.id))notifications.unshift(data);
        }else{
            notifications=data.items;
        }
        render();
    }
    function refreshNotifications(){
        request('communityList');
        updateBadge();
    }
    function statusData(id,meta){
        var d=playerData(),local=getLocal(id),old=d._friends&&d._friends[id];
        if(local&&!local.guest){
            var rooms=d.rooms||{};
            var room=Object.values(rooms).find(function(r){
                return r && Array.isArray(r.players) && r.players.some(function(member){return member===id||member&&member.id===id;});
            });
            var place=room?Number(room.id):Number(meta&&meta.place!==null&&meta.place!==undefined?meta.place:local.place||0);
            if(!room && rooms[place] && Array.isArray(rooms[place].players))place=0;
            room=room||rooms[place];
            return {online:true,local:true,place:place,title:room?badWords(room.title||''):'',gaming:!!(room&&room.gaming)};
        }
        var remote=old?old.server!==false&&old.server!=null&&String(old.server)!==String(d.server):!!(meta&&meta.online&&String(meta.server)!==String(d.server));
        if(old)meta={server:old.server};
        return {online:!!remote,local:false,server:remote&&meta.server};
    }
    function selectTab(tab){
        if(!['friends','incoming','outgoing','invites','notifications'].includes(tab))tab='friends';
        selectedTab=tab;
        $('.p114-friend-tab').each(function(){
            var active=$(this).attr('data-tab')===tab;
            $(this).attr('aria-selected',active?'true':'false').toggleClass('selected',active);
        });
        $('.p114-friend-panel').each(function(){ $(this).toggle($(this).attr('data-panel')===tab); });
    }
    function empty($panel,text){$panel.append($('<div>').addClass('p114-friend-empty').text(text));}
    function render(){
        if(!$('#CommunityDiag').length)return;
        var d=playerData(),list=d.friends||{},metadata=d.friendMeta||[],requests=d.friendRequests||[];
        var incoming=requests.filter(r=>r.incoming===true);
        var outgoing=requests.filter(r=>r.incoming!==true);
        pendingInvites=pendingInvites.filter(r=>!r.expires||r.expires>Date.now());
        updateBadge();
        $('#friend-tab-incoming').text('받은 요청'+(incoming.length?' ('+incoming.length+')':''));
        $('#friend-tab-outgoing').text('보낸 요청'+(outgoing.length?' ('+outgoing.length+')':''));
        $('#friend-tab-invites').text('방 초대'+(pendingInvites.length?' ('+pendingInvites.length+')':''));
        $('#friend-tab-friends').text('친구 '+Object.keys(list).length);
        if(!$stage||!$stage.dialog||!$('#CommunityDiag').is(':visible'))return;
        if(d.guest)selectedTab='notifications';
        $('.p114-friend-tab').not('#friend-tab-notifications').toggle(!d.guest);
        $('.p114-friend-search,.p114-friend-summary').toggle(selectedTab!=='notifications');
        selectTab(selectedTab);
        if(selectedTab==='notifications'){
            renderNotifications();
            return;
        }
        var $friends=$('#comm-friends').empty(),$incoming=$('#comm-incoming').empty(),$outgoing=$('#comm-outgoing').empty(),$invites=$('#comm-invites').empty();
        var byId=Object.create(null);
        metadata.forEach(m=>byId[m.id]=m);
        var IDs=Object.keys(list).map(id=>({id,status:statusData(id,byId[id]),name:visibleName(id,byId[id]&&byId[id].name||list[id])}));
        IDs.sort((a,b)=>Number(b.status.online)-Number(a.status.online)||a.name.localeCompare(b.name,'ko'));
        var onlineCount=IDs.filter(x=>x.status.online).length;
        $('#friend-online-summary').text('온라인 '+onlineCount+'명 · 전체 '+IDs.length+'명');
        if(!IDs.length)empty($friends,'아직 등록된 친구가 없습니다.');
        IDs.forEach(function(item){
            var id=item.id,st=item.status,meta=byId[id],memo=String(list[id]||'');
            var $row=$('<div>').addClass('p114-friend-item');
            var $dot=$('<i>').addClass('p114-friend-dot').toggleClass('online',st.online);
            var $info=$('<div>').addClass('p114-friend-info');
            var $name=$('<div>').addClass('p114-friend-name').text(item.name).attr('title',id);
            var detail=st.online?(st.local?(st.place?(st.gaming?'게임 중':'대기실')+' · '+(st.title||'방 '+st.place):'로비'):'다른 서버 접속 중'):'오프라인';
            $info.append($name,$('<div>').addClass('p114-friend-state').text(detail));
            if(memo&&badWords(memo)!==item.name)$info.append($('<div>').addClass('p114-friend-memo').text(badWords(memo)));
            var $actions=$('<div>').addClass('p114-friend-actions');
            var canInvite=st.online&&st.local&&!st.place&&d.room&&!d.room.gaming&&d.room.master===d.id;
            var canJoin=st.online&&st.local&&st.place&&!d.room&&!!(d.rooms||{})[st.place];
            if(canInvite)$actions.append(button('초대',function(){requestInvite(id);}));
            else if(canJoin)$actions.append(button(st.gaming?'관전':'입장',function(){tryJoin(st.place);}));
            $actions.append(button('메모',async function(){
                var value=await window.parkeolruPrompt('친구 메모 (최대 50자)',memo);
                if(value!==null&&value!==undefined)request('friendEdit',{id:id,memo:String(value)});
            }),button('삭제',async function(){if(await window.parkeolruConfirm(item.name+'님을 친구 목록에서 삭제할까요?'))request('friendRemove',{id:id});}));
            if(st.online&&st.local)$name.addClass('clickable').on('click',function(){requestProfile(id);});
            $row.append($dot,$info,$actions);$friends.append($row);
        });
        function requestRow(r,receive){
            var $row=$('<div>').addClass('p114-friend-item'),name=visibleName(r.id,r.name);
            var stamp=Number(r.createdAt);
            var $info=$('<div>').addClass('p114-friend-info').append(
                $('<div>').addClass('p114-friend-name').text(name).attr('title',r.id),
                $('<div>').addClass('p114-friend-state').text(stamp?new Date(stamp).toLocaleString('ko-KR'):'요청 대기 중'));
            var $actions=$('<div>').addClass('p114-friend-actions');
            if(receive)$actions.append(button('수락',function(){request('friendAddRes',{from:r.id,res:true});}),button('거절',function(){request('friendAddRes',{from:r.id,res:false});}));
            else $actions.append(button('취소',function(){request('friendCancel',{id:r.id});}));
            return $row.append($info,$actions);
        }
        if(!incoming.length)empty($incoming,'받은 친구 요청이 없습니다.');
        incoming.forEach(r=>$incoming.append(requestRow(r,true)));
        if(!outgoing.length)empty($outgoing,'보낸 친구 요청이 없습니다.');
        outgoing.forEach(r=>$outgoing.append(requestRow(r,false)));
        if(!pendingInvites.length)empty($invites,'대기 중인 방 초대가 없습니다.');
        pendingInvites.forEach(function(invite){
            var title=badWords(invite.title||'방 '+invite.from),sender=visibleName(invite.sender,invite.senderName||'플레이어');
            var $row=$('<div>').addClass('p114-friend-item'),$info=$('<div>').addClass('p114-friend-info').append(
                $('<div>').addClass('p114-friend-name').text(title),$('<div>').addClass('p114-friend-state').text(sender+'님의 초대'));
            function respond(accept){
                pendingInvites=pendingInvites.filter(r=>r!==invite);
                request('inviteRes',{from:invite.from,res:accept});
                render();
            }
            $row.append($info,$('<div>').addClass('p114-friend-actions').append(button('입장',()=>respond(true),!d.room),button('거절',()=>respond(false))));
            $invites.append($row);
        });
        selectTab(selectedTab);
        $('#CommunityDiag .dialog-title').text('커뮤니티');
    }
    function receive(data){
        var d=playerData();d.friends=data.friends||{};d.friendMeta=Array.isArray(data.meta)?data.meta:[];d._friends=Object.create(null);d.friendMeta.forEach(function(m){d._friends[m.id]={server:m.online?m.server:false};});d.friendRequests=Array.isArray(data.requests)?data.requests:[];
        var incoming=d.friendRequests.filter(r=>r.incoming===true),fresh=incoming.filter(r=>!knownIncoming.has(r.id));
        if(d.opts&&d.opts.df){
            // Honor the existing auto-deny preference without flooding the socket for a large inbox.
            if(fresh.length)request('friendDenyAll');
        }else if(fresh.length){
            message('받은 친구 요청 '+fresh.length+'건이 있습니다. 커뮤니티 창의 받은 요청에서 확인하세요.');
        }
        knownIncoming=new Set(incoming.map(r=>r.id));
        render();
    }
    function legacyRequest(data){
        if(playerData().opts&&playerData().opts.df)return request('friendAddRes',{from:data.from,res:false});
        var d=playerData();d.friendRequests=d.friendRequests||[];
        if(!d.friendRequests.some(r=>r.id===data.from&&r.incoming))d.friendRequests.push({id:data.from,incoming:true,createdAt:Date.now()});
        message('친구 요청이 왔습니다. 커뮤니티 창에서 확인하세요.');
        render();
    }
    async function invited(data){
        if(playerData().guest){
            var accepted=!(playerData().opts&&playerData().opts.di)&&await window.parkeolruConfirm('방 '+data.from+'에서 초대했습니다. 참여할까요?');
            send('inviteRes',{from:data.from,res:accepted},true);
            return;
        }
        if(playerData().opts&&playerData().opts.di)return request('inviteRes',{from:data.from,res:false});
        pendingInvites=[data];
        message('게임방 초대가 도착했습니다. 커뮤니티 창의 방 초대에서 확인하세요.');
        render();
    }
    function open(showInbox){
        if(showInbox===true){
            if(playerData().guest||notifications.some(item=>item.unread))selectedTab="notifications";
            else if((playerData().friendRequests||[]).some(r=>r.incoming===true))selectedTab='incoming';
            else if(pendingInvites.length)selectedTab='invites';
        }
        request('friendList');refreshNotifications();render();
    }
    window.kkutuFriendUI={render,receive,legacyRequest,invited,open,notifications:receiveNotifications,refreshNotifications,updateBadge};
    $(function(){
        _setInterval(function(){if(playerData().id)refreshNotifications();},5000);
        $('.p114-friend-tab').on('click',function(){selectTab($(this).attr('data-tab'));render();});
        $('#comm-friend-add').on('click',function(){
            var id=$('#friend-query').val().trim();
            if(!id){message('닉네임 또는 유저 ID를 입력해 주세요.');return;}
            request('friendAdd',{target:id});
            $('#friend-query').val('');
            selectedTab='outgoing';render();
        });
        $('#friend-query').on('keydown',function(e){if(e.key==='Enter'){e.preventDefault();e.stopPropagation();$('#comm-friend-add').click();}});
        $('#profile-friend-add').on('click',function(){var id=playerData()._profiled;if(id){request('friendAdd',{target:id});selectedTab='outgoing';}});
        $('#friend-refresh').on('click',function(){open(false);});
        document.addEventListener('visibilitychange',function(){if(!document.hidden&&playerData().id)open();});
        _setInterval(function(){if(playerData().id&&!playerData().guest)request('friendList');render();},20000);
    });
})(window);
