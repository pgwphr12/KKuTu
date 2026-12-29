/* 쯔투온라인: 설정에서 적용된 사운드팩에만 모레미 트롤페이스를 표시합니다. */
(function () {
    "use strict";
    if (typeof renderMoremi !== "function" ||
        typeof kkutuActivateSoundPack !== "function" ||
        typeof kkutuApplySoundPreferencesFromUI !== "function") return;

    var packName = "쯔투온라인";
    var originalRenderMoremi = renderMoremi;
    var originalActivate = kkutuActivateSoundPack;
    var originalApply = kkutuApplySoundPreferencesFromUI;
    var originalAvailability = kkutuUpdatePersonalAudioAvailability;

    var originalConnectToRoom = typeof connectToRoom === "function" ? connectToRoom : null;
    var preferenceSocket = null;

    function sendRoundIntroPreference() {
        if (!preferenceSocket || rws !== preferenceSocket || preferenceSocket.readyState !== 1) return;
        preferenceSocket.send(JSON.stringify({
            type: "roundIntroPreference",
            extended: $data.soundPack === packName
        }));
    }

    if (originalConnectToRoom) connectToRoom = function () {
        var oldSocket = rws;
        var result = originalConnectToRoom.apply(this, arguments);
        var socket = rws;
        if (socket && socket !== oldSocket) {
            socket.addEventListener("message", function (event) {
                if (socket !== rws) return;
                var data;
                try { data = JSON.parse(event.data); } catch (e) { return; }
                // The worker has completed authentication and room entry.
                if (data.type === "connRoom" && data.user && data.user.id === $data.id) {
                    preferenceSocket = socket;
                    sendRoundIntroPreference();
                }
            });
            socket.addEventListener("close", function () {
                if (preferenceSocket === socket) preferenceSocket = null;
            });
        }
        return result;
    };

    function syncTrollFace() {
        document.documentElement.classList.toggle("zzutu-trollface-active",
            $data.soundPack === packName);
    }

    renderMoremi = function (target, equip) {
        var result = originalRenderMoremi.apply(this, arguments);
        // Keep the original equipment and layers in place so that switching
        // packs restores an avatar immediately, including open previews.
        $(target).append($("<img>", {
                "class": "moremies moremi-trollface",
                src: "/img/kkutu/moremi/clothes/troll.png",
                alt: "",
                "aria-hidden": "true"
            }).one("load", function () {
                $(this).parent().addClass("zzutu-moremi");
            }).one("error", function () {
                $(this).remove();
            }).css({ width: "100%", height: "100%" }));
        return result;
    };

    kkutuActivateSoundPack = function () {
        var result = originalActivate.apply(this, arguments);
        syncTrollFace();
        sendRoundIntroPreference();
        return result;
    };

    kkutuUpdatePersonalAudioAvailability = function () {
        originalAvailability.apply(this, arguments);
        // The personal audio manager only works with an applied custom pack.
        var pendingCustom = $("#sound-pack").val() === "custom" && !kkutuIsCustomSoundPack();
        if (pendingCustom) {
            $("#personal-audio-open").prop("disabled", true).attr("aria-disabled", "true");
            $("#personal-audio-row").addClass("is-disabled");
            $("#personal-audio-hint").text("적용을 누르면 개인 음원을 관리할 수 있습니다.");
        }
    };

    // Selecting a new item only changes the pending setting.
    kkutuPreviewSoundPackFromUI = function () {
        kkutuUpdatePersonalAudioAvailability();
        if ($("#sound-pack").val() !== "custom") kkutuPersonalAudioShow(false);
    };

    kkutuApplySoundPreferencesFromUI = function () {
        var previous = $data.soundPack;
        var bgmKey = $data.bgm && $data.bgm.key;
        var result = originalApply.apply(this, arguments);
        kkutuUpdatePersonalAudioAvailability();
        if (previous !== $data.soundPack && bgmKey && $sound && $sound[bgmKey]) {
            playBGM(bgmKey);
        }
        return result;
    };

    // Closing settings without applying discards the pending pack selection.
    $(document).on("click.zzutuSoundPack", "#SettingBtn", function () {
        $("#sound-pack").val($data.soundPack || "default");
        kkutuUpdatePersonalAudioAvailability();
    });

    syncTrollFace();
})();
