@Entry
@Component
struct Index {
  @State tab: number = 0;
  @State tasks: string[] = ['复习本周课程', '准备课程汇报', '整理课堂笔记'];
  @State done: number[] = [];
  @State draft: string = '';
  @State day: number = 0;
  private readonly days: string[] = ['今天', '明天', '后天'];
  private readonly events: string[] = ['09:00  课堂复习', '14:00  小组讨论', '16:30  汇报彩排'];
  private readonly tabs: string[] = ['工作台', '待办', '日历'];

  @Builder
  navItem(index: number) {
    Button(this.tabs[index], { type: ButtonType.Normal })
      .fontSize(15).fontWeight(this.tab === index ? FontWeight.Bold : FontWeight.Medium)
      .fontColor(this.tab === index ? '#FFFFFF' : '#315B50')
      .backgroundColor(this.tab === index ? '#246557' : '#E6F0E9')
      .borderRadius(12).height(44).layoutWeight(1)
      .onClick(() => { this.tab = index; })
  }

  @Builder
  taskItem(title: string, index: number) {
    Row({ space: 12 }) {
      Button(this.done.includes(index) ? '✓' : '○', { type: ButtonType.Circle })
        .width(40).height(40).fontSize(20)
        .fontColor(this.done.includes(index) ? '#FFFFFF' : '#246557')
        .backgroundColor(this.done.includes(index) ? '#246557' : '#EBF3EC')
        .accessibilityText((this.done.includes(index) ? '取消完成：' : '标为完成：') + title)
        .onClick(() => {
          if (this.done.includes(index)) {
            this.done = this.done.filter((value: number) => value !== index);
          } else {
            this.done = [...this.done, index];
          }
        })
      Text(title).fontSize(16).fontColor(this.done.includes(index) ? '#587568' : '#193D33')
        .maxLines(2).layoutWeight(1)
        .decoration({ type: this.done.includes(index) ? TextDecorationType.LineThrough : TextDecorationType.None })
    }.width('100%').padding(12).backgroundColor('#FFFFFF').borderRadius(12)
  }

  @Builder
  dayItem(index: number) {
    Button(this.days[index], { type: ButtonType.Normal })
      .layoutWeight(1).height(42).borderRadius(10)
      .fontColor(this.day === index ? '#FFFFFF' : '#315B50')
      .backgroundColor(this.day === index ? '#246557' : '#E6F0E9')
      .onClick(() => { this.day = index; })
  }

  build() {
    Scroll() {
      Column({ space: 18 }) {
        Row({ space: 12 }) {
          Text('锚').width(42).height(42).textAlign(TextAlign.Center)
            .fontColor('#FFFFFF').fontWeight(FontWeight.Bold).fontSize(24)
            .backgroundColor('#246557').borderRadius(12)
          Column({ space: 4 }) {
            Text('Study Anchor').fontSize(25).fontWeight(FontWeight.Bold).fontColor('#193D33')
            Text('鸿蒙离线演示 · 示例数据').fontSize(12).fontColor('#4C6C60')
          }.alignItems(HorizontalAlign.Start).layoutWeight(1)
        }.width('100%')
        Row({ space: 8 }) {
          this.navItem(0)
          this.navItem(1)
          this.navItem(2)
        }.width('100%')

        if (this.tab === 0) {
          Column({ space: 10 }) {
            Text('把今天的学习安排好').fontSize(24).fontWeight(FontWeight.Bold).fontColor('#193D33')
            Text('已完成 ' + this.done.length + ' / ' + this.tasks.length + ' 项待办')
              .fontSize(15).fontColor('#315B50')
            Progress({ value: this.done.length, total: this.tasks.length, type: ProgressType.Linear })
              .width('100%').color('#246557')
            Button('查看待办').backgroundColor('#246557').onClick(() => { this.tab = 1; })
          }.width('100%').alignItems(HorizontalAlign.Start).padding(18)
            .backgroundColor('#DFEDE3').borderRadius(16)
          Column({ space: 10 }) {
            Text('下一项日程').fontSize(18).fontWeight(FontWeight.Bold).fontColor('#193D33')
            Text(this.events[0]).fontSize(16).fontColor('#315B50')
            Button('打开日历').backgroundColor('#246557').onClick(() => { this.tab = 2; })
          }.width('100%').alignItems(HorizontalAlign.Start).padding(18)
            .backgroundColor('#FFFFFF').borderRadius(16)
        } else if (this.tab === 1) {
          Text('待办清单').fontSize(23).fontWeight(FontWeight.Bold).fontColor('#193D33')
          Row({ space: 8 }) {
            TextInput({ placeholder: '添加一项演示待办', text: this.draft })
              .maxLength(80).height(46).layoutWeight(1).onChange((value: string) => { this.draft = value; })
            Button('添加').backgroundColor('#246557').enabled(this.draft.trim().length > 0)
              .onClick(() => {
                const value: string = this.draft.trim();
                if (value.length > 0 && this.tasks.length < 24) {
                  this.tasks = [...this.tasks, value];
                  this.draft = '';
                }
              })
          }.width('100%')
          if (this.tasks.length >= 24) {
            Text('演示清单最多显示 24 条。').fontSize(13).fontColor('#4C6C60')
          }
          ForEach(this.tasks, (title: string, index: number) => {
            this.taskItem(title, index)
          }, (title: string, index: number) => index.toString())
        } else {
          Text('学习日历').fontSize(23).fontWeight(FontWeight.Bold).fontColor('#193D33')
          Row({ space: 8 }) {
            this.dayItem(0)
            this.dayItem(1)
            this.dayItem(2)
          }.width('100%')
          Column({ space: 9 }) {
            Text(this.days[this.day] + '安排').fontSize(17).fontWeight(FontWeight.Bold).fontColor('#193D33')
            Text(this.events[this.day]).fontSize(18).fontColor('#315B50')
          }.width('100%').alignItems(HorizontalAlign.Start).padding(18)
            .backgroundColor('#FFFFFF').borderRadius(16)
        }
        Text('此版本仅供展示，不联网；演示待办重启后重置。')
          .fontSize(12).fontColor('#4C6C60').width('100%')
      }.width('100%').constraintSize({ maxWidth: 700 }).alignItems(HorizontalAlign.Start).padding(20)
    }.width('100%').height('100%').align(Alignment.Top).backgroundColor('#F1F6EF')
  }
}

