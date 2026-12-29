'use strict';

(() => {
    const key = 'kkutu-ui';
    const root = document.documentElement;
    const styles = document.querySelectorAll('link[href*="/modern_kkutu.css"], link[href*="/p112_lobby_font.css"]');
    function applyTheme(value) {
        const classic = value === 'classic';
        root.dataset.gameUi = classic ? 'classic' : 'modern';
        styles.forEach(link => { link.media = classic ? 'not all' : 'all'; });
    }

    try { applyTheme(localStorage.getItem(key)); }
    catch { applyTheme('modern'); }

    document.addEventListener('DOMContentLoaded', () => {
        const dialog = document.getElementById('SettingDiag');
        if (!dialog) return;
        const content = dialog.querySelector('.setting-content');
        const sections = Array.from(content.querySelectorAll('.setting-section'));
        const select = dialog.querySelector('#setting-ui');
        const nav = document.createElement('div');
        nav.className = 'setting-categories';
        nav.setAttribute('role', 'group');
        nav.setAttribute('aria-label', '설정 분류');
        content.before(nav);
        const buttons = sections.map((section, index) => {
            const heading = section.querySelector('.setting-section-title');
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = heading.textContent;
            section.id = 'setting-category-' + index;
            button.setAttribute('aria-controls', section.id);
            button.addEventListener('click', () => activate(index));
            nav.append(button);
            return button;
        });
        function activate(index) {
            sections.forEach((section, i) => {
                section.hidden = i !== index;
                buttons[i].setAttribute('aria-pressed', String(i === index));
            });
            content.scrollTop = 0;
        }
        function soundState() {
            const value = id => dialog.querySelector(id)?.value ?? '';
            return {
                pack: value('#sound-pack'),
                lobby: value('#server-lobby-bgm')
            };
        }
        let savedSound;
        function reset() {
            select.value = root.dataset.gameUi;
            activate(0);
            queueMicrotask(() => { savedSound = soundState(); });
        }
        reset();
        document.getElementById('SettingBtn').addEventListener('click', reset, true);
        document.getElementById('setting-ok').addEventListener('click', () => {
            const current = soundState();
            const changedPack = savedSound.pack !== current.pack || savedSound.lobby !== current.lobby;
            applyTheme(select.value);
            if (changedPack) {
                queueMicrotask(() => {
                    window.alert('로비 BGM 및 사운드팩이 변경되었습니다.\n잠시 후 변경된 로비 BGM 및 사운드팩이 적용됩니다.');
                });
            }
            try { localStorage.setItem(key, select.value); } catch {}
        });
    });
})();
