# 文件格式

数据目录：默认是本项目文件夹下的 `data/`（环境变量 `VIBE_LEARNING_HOME` 可以换；原版默认 `~/.vibe-learning/`）。

| 文件 | 谁写 | 内容 |
|---|---|---|
| `profile.json` | 学习者（可选） | `{"learner": "学习者是谁、喜欢怎么学"}`，新开的项目都带上这段；没有就用默认的 |
| `settings.json` | 页面左边「设置」写 | 模型接口：`{"baseUrl":"https://api.deepseek.com","model":"deepseek-flash","apiKey":"…"}`。密钥只留在这台电脑，不进项目文件夹、不进导出、不随项目迁移 |
| `server.log` | 服务 | 日志 |
| `<slug>/topic.json` | 首页开项目时服务写，后台开题再补全 | 项目名、学习者、资料线索、底稿、起步问题、讲解顺序 |
| `<slug>/data/qa/<id>.json` | 页面写 | 一次问答 |
| `<slug>/materials/<id>.json` | 学习页「材料」写 | 粘贴进主题的一段材料：`{"id","title","text","at"}`。一个项目最多 10 份，每份不超过 20 万字 |
| `<slug>/files/` | 旧版页面写 | 以前 AI 存下的资料（现在模型没有写文件的工具，页面不再新增） |
| `<slug>/media/`、`<slug>/source/` | 做课程的工具 | 只有课程项目有：笔记里的截图；老师的原话，一块一份 |
| `discussions/<id>.json` | 多视角探讨页写 | 一场探讨：题目、材料、三份发言、地图、来源、摘要、是否已带回 |
| `_course/…` | 做课程的工具 | 只有课程项目有。下划线开头，不算项目 |
| `_deleted/<日期时间>-<slug>/` | 服务 | 首页上删掉的项目，整个挪到这里，首页不再列。挪回数据目录、去掉前面的日期时间就找回来了。下划线开头，不算项目 |
| `_deleted/<slug>-备注/qa/<id>.json` | 服务 | 学习页上删掉的备注（连同挂在它下面的备注），每个问答挪到这里。挪回 `<slug>/data/qa/` 就找回来了 |
| `_deleted/<slug>-材料/<id>.json` | 服务 | 学习页上删掉的材料，挪到这里 |

学习页不再生成 `index.html`：服务每次打开都用 `template.html` 现场生成。以前留下的 `index.html`、`meta.json` 没用了，留着不影响。

学习者的问答和资料，不改不删，除非学习者要求。改数据前先看清每个文件是谁写的，学习者可能刚在页面上问过。

## topic.json

```jsonc
{
  "schema": 2,
  "slug": "mvs1j7ovsvz",             // 小写字母、数字、连字符；和目录名一样
  "title": "VS Code 怎么用",          // 主题名，短
  "scope": "这次想弄懂什么，一句话",
  "learner": "学习者是谁、会什么、为什么学、喜欢怎么学",
  "sources": [                        // 资料线索。模型不能读文件、不能上网，这里只当「这是关于什么的」的提示
    { "path": "/Users/me/Projects/my-site", "note": "他自己的代码" },
    { "url": "https://code.visualstudio.com/docs", "note": "官方文档" }
  ],
  "brief": "底稿：整理好的事实、数字、学习者自己的情况。页面上的 AI 每次都会读到",
  "starters": ["可以从这里问起的问题，2 到 4 个"],
  "order": "concrete",                // 讲解顺序：concrete 具体到抽象、abstract 抽象到具体、deps 依赖递进、overview 总分展开；不写按 concrete
  "createdAt": "2026-10-27T00:00:00.000Z",
  "preparing": true,                  // 只在刚开的项目上：后台还在起标题、写底稿；写好了就去掉
  "course": {                         // 只有课程项目有（做课程的工具写，公开版不带这个工具）：一门视频课的一集
    "id": "python",                   // 课的 id：同一门课的几集写一样的，首页按它收成一张卡片，这门课的页在 /_course/<id>/
    "name": "某门课", "no": 1, "total": 9, "teacher": "谁讲的",
    "duration": "2:02:28",            // 视频多长
    "video": "/Users/me/Movies/…/01.mp4"  // 视频文件；页面从 <slug>/video 播放，能拖进度条
  }
}
```

`sources` 里有敏感文件（密钥、密码）时，在 `note` 里写明「只看结构，不写出来」。

## data/qa/<id>.json：一次问答

```jsonc
{
  "id": "q1a17c555744",               // 和文件名一样
  "at": "2026-10-27T00:00:00.000Z",
  "q": "学习者的问题",
  "thread": "mvqp1x2abc",              // 可选：在哪条备注那一页里；没有就是开头那一页
  "retention": "temporary",           // 可选，只在一条备注的第一条问答上：临时对话。没有这个字段就是保留进学习树（旧数据都按保留算）
  "anchor": { "qa": "<问答 id>", "start": 30, "end": 38, "text": "选中的那段" },  // 只有一条备注的第一个问答有：从哪个问答的回答里、哪一段长出来
  "retell": { "qa": "<问答 id>" },      // 只有一页复述的第一个问答有：复述的是哪个回答。复述页也用 thread 记一页，但不挂在原文下面
  "origin": {                           // 可选：和学习页以外的东西连着
    "discussionId": "mx3ebyteroz",     // 从多视角探讨分出来的这一页：哪一场探讨、哪一条发言、选中了哪段
    "role": "science",
    "quote": "选中的那段",
    "project": "MicroLED 显示原理"
  },
  "kind": "summary",                  // 可选：从探讨带回来的摘要卡片。它没有 anchor，直接挂回原来的那一页（thread），或者开头那一页
  "lesson": { "part": "learn", "no": 2, "from": 1260, "to": 3900, "raw": "/…/source/块2 ….md" },
                                       // 只有课程项目的笔记有（做课程的工具写）：part 是 pre（预习）、learn（学）、review（复习）；
                                       // 学的那几块还有第几块、视频里从几秒到几秒、这一块老师原话的文件。笔记不算学习者问的问题
  "near": "<笔记的问答 id>",            // 只在课程项目开头那一页上学习者问的问题上：问的时候正在看笔记的哪一块，回答就接在那一块后面
  "color": "red",                      // 可选，只在带 anchor 或 retell 的那个问答上：学习者给这一页（这条备注）标的颜色，red、pink、coral、orange、brown、sand、lime、green、mint、teal、cyan、sky、indigo、violet、purple、magenta、gray、slate 之一
  "blocks": [                          // 回答本身：text、view、saved，格式见 answer-spec.md。课程的笔记里还有 img、fold 和一步一张图的 steps，见下面
    { "t": "text", "md": "……" },
    { "t": "view", "kind": "flow", "…": "…" }
  ],
  "interrupted": true,                 // 可选：回答中途断了，存下的是收到的部分
  "marks": [                           // 可选：学习者在这个回答里标黄的地方
    { "start": 12, "end": 40, "text": "标记的原文" }  // 在回答文字（textContent）里的位置；对不上时按原文找
  ],
  "qmarks": [                          // 可选：学习者在自己的问题里标黄的地方，位置算在问题文字 q 里
    { "start": 0, "end": 4, "text": "标记的原文" }
  ]
}
```

`blocks` 里复述页上 AI 画的图（`kind: "draw"`），学习者点了「收进思维模型」，会多一个 `"kept": "<收进来的时间>"`，首页的「思维模型」一栏就列这些图；再点一下取消，字段删掉。

一步步翻的图（`kind: "steps"`，「上一步」「下一步」翻）有两种写法。每一页的话有两种放法：`say` 是已经画在图里的那句话的纯文字，页面上不另显示，只给目录、搜索和后面的回答读（边讲边画）；`md` 是旧写法，显示在图上面。

- 页面上的 AI 回答用的：只有一张完整的图，`{"t":"view","kind":"steps","title":"……","alt":"……","steps":[{"say":"第 1 页图里那句话"},{"say":"……"}],"svg":"<svg…>"}`。图里的东西标 `data-step="2"`（第 2 页起出来）或 `data-step="2-3"`（只在第 2 到 3 页），翻到哪页亮到哪；不标的一直在。图里的话包在 `data-say="3"` 里：第 3 页出来，翻过去以后变淡。
- 课程笔记用的（做课程的工具写）：一页一张图，`steps` 里每页带自己的 `svg`：`{"t":"view","kind":"steps","title":"……","alt":"……","steps":[{"svg":"<svg…>","say":"这一页图里那句话"}]}`。前面几页的话变淡，画图时就画好。

课程笔记里另外两种块（只有做课程的工具写，页面上的 AI 不用）：

- `{"t":"img","items":[{"src":"media/文件名.jpg","caption":"说明"}]}`：一排截图，点了看大图。
- `{"t":"fold","kind":"raw"|"quiz","title":"……","md":"……"}`：折起来的一段。raw 是老师原话，quiz 是自测题（标题是题目，点开是答案）。

文字里的时间（`0:41`、`0:41:12`，时:分 或 时:分:秒；`0:21–1:05` 算一个）在课程项目里会变成能点的链接，点了视频跳过去。

一页复述也是 `thread` 相同的一串问答，第一个带 `retell`。它在复述合集下面，不在原文那一页的侧栏里。

一条备注就是 `thread` 相同的一串问答；它挂在 `anchor.qa` 那个问答的回答上，那个问答在哪一页，备注就在哪一页的侧栏里。备注里还能再长备注，一层层下去。

旧版本留下的字段（`topic.json` 的 `root`、`base`；问答里的 `tier`、`focus`、`angles`、`ctx`、`pano`、`extra`；`data/meta/map.json`）页面不再用，留着不影响。问答里的 `extra` 还会接在原回答后面显示。

## discussions/<id>.json：一场多视角探讨

```jsonc
{
  "id": "mx3ebyteroz",
  "question": "要放在一起看的问题",
  "mode": "cross",                     // cross 文理交叉、levels 高低层次、branches 学科分支
  "material": "用户贴的材料",           // 可选
  "statements": [                      // 三份发言，互相看不见
    { "id": "humanities", "name": "文科视角", "claim": "一句主张", "premises": [], "evidence": [], "scope": "", "uncertainty": "" }
  ],
  "map": {                             // 整理出来的地图；每一项的 ids 指向发言的 id
    "agreement": false,
    "consensus": [{ "point": "", "ids": ["humanities", "science"] }],
    "premise": [], "evidence": [], "terms": [], "open": []
  },
  "note": "有效发言不足时写的说明",
  "label": "AI 模拟视角",
  "createdAt": "2026-11-30T00:00:00.000Z",
  "origin": { "slug": "<项目>", "qa": "<问答 id>", "thread": "<页>", "quote": "选中的那段", "project": "项目名" }, // 从学习页分叉出来的才有
  "summary": "生成过、还没接收的摘要",   // 可选
  "accepted": { "slug": "<项目>", "qa": "<摘要卡片的问答 id>", "thread": "<页>", "at": "…" }, // 接收后才有
  "followups": [                       // 可选：对某一个视角的追问，最近的在后，最多 40 条
    { "role": "science", "question": "追问", "text": "这个视角的回答", "at": "…" }
  ]
}
```

## 接口

页面用的本机接口（都在 `127.0.0.1` 上，只认本机地址和本机 Origin）：

| 做什么 | 接口 |
|---|---|
| 首页数据 | `GET /api/home` |
| 项目列表 | `GET /api/projects` |
| 开新项目 | `POST /api/new`（或 `POST /api/projects`） |
| 项目本身 | `GET /api/topic?slug=`、`PUT /api/topic`（改标题、范围、讲解顺序） |
| 会话树 | `GET /api/tree?slug=`（从问答现场算出来，没有单独的 sessions.json） |
| 一次问答 | `POST /<slug>/api/ask`（NDJSON 流；断开连接就是停止） |
| 存取问答 | `GET/PUT/DELETE /<slug>/api/doc?path=qa/<id>` |
| 材料 | `GET/POST/DELETE /api/materials?slug=`、`GET /api/material?slug=&id=` |
| 多视角探讨 | `POST /api/discuss`（NDJSON）、`POST /api/discuss/summary`、`POST /api/followup` |
| 讲懂一个点 | `POST /api/quicklearn`（探讨页侧栏） |
| 收进学习树 | `POST /api/branch/keep`（一条临时备注） |
| 摘要带回 | `POST /api/artifacts/accept` |
| 导出讲义 | `GET /api/export?slug=&format=md\|html` |
| 项目迁移 | `GET /api/project/zip?slug=` |
| 文件工厂 | `POST /api/learning-page` → `{ title, html }` |
| 模型接口 | `GET/POST /api/provider`、`POST /api/provider/test` |

方案书里的 `/projects/:id/tree`、`/sessions/:id`、`/runs/:id/events` 是同一件事的另一种写法：项目就是 `data/<slug>/`，一页就是 `thread` 相同的一串问答，任务是那条 NDJSON 流。没有单独的任务表和 SSE。
