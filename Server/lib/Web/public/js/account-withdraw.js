'use strict';

document.addEventListener('DOMContentLoaded', () => {
    const open = document.getElementById('withdraw-account');
    if (!open) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'withdraw-dialog';
    dialog.setAttribute('aria-labelledby', 'withdraw-title');
    dialog.innerHTML = [
        '<h2 id="withdraw-title">회원 탈퇴</h2>',
        '<p></p><label hidden>확실합니다. 를 입력하세요',
        '<input type="text" autocomplete="off" autocorrect="off" spellcheck="false"></label>',
        '<div role="alert"></div><footer><button type="button">취소</button>',
        '<button type="button">계속</button></footer>'
    ].join('');
    document.body.append(dialog);
    const message = dialog.querySelector('p');
    const label = dialog.querySelector('label');
    const input = dialog.querySelector('input');
    const error = dialog.querySelector('[role=alert]');
    const [cancel, proceed] = dialog.querySelectorAll('button');
    const phrase = '확실합니다.';
    const steps = [
        ['회원 탈퇴를 진행할까요? 계정과 게임 기록, 친구 목록, 작성한 글과 댓글이 삭제됩니다.', '계속', 'start'],
        ['정말 탈퇴하시겠어요? 작성한 글에 달린 댓글도 함께 삭제되며, 삭제한 데이터는 복구할 수 없습니다.', '최종 확인', 'confirm'],
        ['마지막으로 아래 문구를 마침표까지 정확히 입력해 주세요.', '회원 탈퇴', 'finish']
    ];
    let step, token, busy = false;
    function render() {
        message.textContent = steps[step][0];
        proceed.textContent = steps[step][1];
        error.textContent = '';
        label.hidden = step !== 2;
        input.value = '';
        proceed.disabled = step === 2;
        cancel.disabled = false;
        if (step === 2) input.focus();
        else cancel.focus();
    }
    open.onclick = () => {
        step = 0;
        token = null;
        dialog.showModal();
        render();
    };
    input.oninput = () => { proceed.disabled = busy || input.value !== phrase; };
    cancel.onclick = () => dialog.close();
    dialog.oncancel = event => { if (busy) event.preventDefault(); };
    proceed.onclick = async () => {
        if (busy || (step === 2 && input.value !== phrase)) return;
        busy = cancel.disabled = proceed.disabled = true;
        try {
            const response = await fetch('/account/withdraw/' + steps[step][2], {
                method: 'POST',
                headers: {'Content-Type': 'application/json', 'X-Account-Action': 'withdraw'},
                body: JSON.stringify({token, phrase: input.value})
            });
            if (!response.ok) throw new Error();
            const result = await response.json();
            if (result.deleted) {
                if (result.cleanupPending) alert('회원 탈퇴가 완료되었습니다. 일부 추가 정리는 관리자에게 문의해 주세요.');
                location.replace('/');
                return;
            }
            if (!result.token || step === 2) throw new Error();
            token = result.token;
            step++;
            render();
        } catch (err) {
            step = 0;
            token = null;
            render();
            error.textContent = '처리 결과를 확인할 수 없습니다. 새로고침 후 로그인 상태를 확인해 주세요.';
        } finally {
            busy = false;
        }
    };
});
