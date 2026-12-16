# 글꼴

게임 화면 리마스터(A 말랑 젤리)에서 쓰는 글꼴 3개예요. 앱에서 쓰는 글자만 남기고 잘라서 woff2로 넣었어요. CSS에서는 원래 이름과 겹치지 않게 `JB Jua`, `JB Fredoka`, `JB Music`으로 불러요 (`css/base.css`의 `@font-face`).

| 파일 | 원본 | 쓰는 곳 | 남긴 글자 |
|---|---|---|---|
| `jua-app.woff2` | 주아 (Jua) Regular | 화면 제목, 버튼 글자, 질문 글, "빙고!", 말랑이 이름 | `jua-chars.txt`의 글자 (보이는 ASCII 전부 + 앱 화면 글의 한글·기호) |
| `fredoka-app.woff2` | Fredoka (가변 글꼴) | 칸의 코드 이름, 숫자, 구성음 | 보이는 ASCII 전부와 `· … × — – ø ° ’`. 폭 100으로 고정하고 굵기 500~600만 남김 |
| `music-app.woff2` | Noto Music Regular | ♭ ♯ 두 글자 | 공백, ♭, ♯ |

- 주아에는 `· … → ↘ ↙ ✓ ✕ ♭ ♯` 같은 기호가 없어요. 목록에는 들어 있지만 잘라 낸 파일에는 빠지고, 화면에서는 기기 글꼴로 그려져요.
- 원본은 Google Fonts 저장소(github.com/google/fonts)의 `ofl/jua`, `ofl/fredoka`, `ofl/notomusic` 폴더에서 2026-12-16에 받았어요.

## 라이선스

세 글꼴 모두 SIL Open Font License 1.1이에요. 라이선스 글은 `OFL-Jua.txt`, `OFL-Fredoka.txt`, `OFL-NotoMusic.txt`에 있어요.

- 저작권 줄에 "Reserved Font Name"(예약된 글꼴 이름)이 없어서, 잘라 낸 파일의 글꼴 이름은 원본 그대로 두었어요 (2026-12-16 확인).
- 한 파일 버전(`dist/jazz-bingo-standalone.html`)에는 글꼴이 data URL로 들어가고, 파일 맨 위 주석에 이 라이선스 글이 같이 들어가요.

## 다시 자르기

새 문구를 넣으면 `npm test`의 글자 목록 검사(U7)가 실패해요. 그러면 아래 순서로 목록과 주아를 다시 만들어요. `fonttools`(pyftsubset)가 필요해요 (`python3 -m pip install 'fonttools[woff]'`). 원본 파일 경로는 받은 곳에 맞게 바꿔요.

```sh
node tools/font-chars.mjs
python3 -m fontTools.subset Jua-Regular.ttf --text-file=fonts/jua-chars.txt --layout-features='*' --flavor=woff2 --name-IDs='*' --no-hinting --output-file=fonts/jua-app.woff2
```

Fredoka와 Noto Music은 글자가 바뀌지 않으면 다시 자를 필요가 없어요. 자를 때 쓴 명령은 이래요.

```sh
python3 -m fontTools.varLib.instancer Fredoka.ttf wdth=100 wght=500:600 -o fredoka-500-600.ttf
python3 -m fontTools.subset fredoka-500-600.ttf --text="$(python3 -c "print(''.join(chr(c) for c in range(0x20,0x7f))+'·…×—–ø°’')")" --layout-features='kern,liga,calt,ccmp,locl,mark,mkmk,tnum,pnum,lnum' --flavor=woff2 --name-IDs='*' --no-hinting --output-file=fonts/fredoka-app.woff2
python3 -m fontTools.subset NotoMusic-Regular.ttf --unicodes=U+0020,U+266D,U+266F --layout-features='' --flavor=woff2 --name-IDs='*' --no-hinting --output-file=fonts/music-app.woff2
```
