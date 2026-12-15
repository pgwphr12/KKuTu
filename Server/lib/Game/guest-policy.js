/** 파얼끄투: 게스트 방 제목 허용 목록 (20자 이하).
 * 이 파일의 TITLES 배열만 바꾸면 Master/Worker 및 화면 선택지가 함께 변경됩니다.
 */
'use strict';
const TITLES = Object.freeze([
    '누구나 환영합니다',
    '함께 끝말잇기',
    '즐거운 끄투 한판',
    '초보자 환영',
    '자유롭게 게임해요'
]);
exports.TITLES = TITLES;
exports.isAllowedTitle = function(title) {
    return typeof title === 'string' && TITLES.includes(title.trim());
};
