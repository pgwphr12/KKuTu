/** P1.1.2d Tailwind font configuration for future component work. */
module.exports = {
  content: ['./lib/Web/views/**/*.pug', './lib/Web/public/**/*.html', './lib/Web/public/**/*.js'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Noto Sans KR', 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', 'sans-serif'],
        game: ['Jua', 'Noto Sans KR', 'Pretendard', 'sans-serif'],
        mono: ['Consolas', 'D2Coding', 'Noto Sans Mono', 'monospace']
      }
    }
  },
  plugins: []
};
