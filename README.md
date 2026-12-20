# ASCII 生日蛋糕

用文字符號畫成的生日蛋糕。拖著火柴點亮蠟燭，許個願，再對著手機吹熄它。

**線上版：** https://jchang6513.github.io/ascii-cake/

## 送人

按頁面上的「做一個送人」，或自己組網址：

`https://jchang6513.github.io/ascii-cake/?name=小明&candles=7`

- `name`：壽星的名字，最多 12 個字
- `candles`：蠟燭數，1–20 根，預設 5 根

## 開發

純 HTML、Canvas 與 JavaScript，沒有相依套件，也不用建置。

```sh
python3 -m http.server 8000   # localhost 也能使用麥克風
npm test                      # 用合成聲音測試吹氣判斷
```

設計說明見 [docs/design.md](docs/design.md)。

## 隱私

麥克風的聲音只在你的裝置上即時分析，不錄音、不上傳。

## 靈感來源

[ASCII Lab](https://github.com/sapozhkov/ascii-lab-public)、[ASCII Anything](https://www.asciianything.dev/)、[birthday-cake.online](https://www.birthday-cake.online/)。程式碼皆為重新撰寫。
