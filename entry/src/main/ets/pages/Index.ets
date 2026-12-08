import { NoteShare, NoteShareSnapshot, NOTE_SHARE_MAX_BYTES, previewNoteShare, makeNoteShare, readNoteShare, sameSharedNote, mergeSharedNote } from '../data/NoteShare';
import { FixedCourseInput, FixedCourseCandidate, FixedCourseMove, canMoveFixedSeries, previewFixedCourse, applyFixedCourse, previewFixedCourseMove, applyFixedCourseMove } from '../data/FixedCourse';
import { isLatexFile, localLatexReading } from '../data/LatexKnowledge';
import { KnowledgeBatch, KnowledgeFile, KNOWLEDGE_BATCH_LIMIT, planKnowledgeBatch, prepareKnowledge } from '../data/KnowledgeBatch';
import { StudyBackup, BACKUP_BYTES, makeStudyBackup, readStudyBackup, mergeStudyBackup } from '../data/StudyBackup';
import { saveBackupFile, saveTaskFile, saveCalendarFile, saveNoteShareFile } from '../data/BackupFile';
import { DueItem, dueTimeLabel, toDueMinute, pendingDeadlines } from '../data/DeadlineBridge';
import { CalendarComparison, applyCalendar, compareCalendar } from '../data/CalendarImportPlan';
import { LocalPlanDraft, PlannedSlot, PlanRejection, eligibleLocalPlan, previewLocalPlan, commitLocalPlan, previewLocalPlanUndo, undoLocalPlan } from '../data/LocalPlanner';
import { common } from '@kit.AbilityKit';
import { selectText, selectTexts } from '../data/SelectedText';
import { CanvasReadSession, CanvasPreview, CourseChoice, CanvasKnowledge, CanvasPageChoice, CanvasModuleChoice, CanvasModulePageChoice, CanvasAnnouncement } from '../data/CanvasBridge';
import { deviceTimeZone, ianaParts } from '../vendor/desktop/ics-timezone';
import { readCalendar, eventTime, sampleCalendar, makeCalendarFile, CALENDAR_FILE_MAX_BYTES } from '../data/CalendarBridge';
import { MAX_TASK_CSV_BYTES } from '../vendor/desktop/task-csv';
import { PortableTask, taskInput, readPortableTasks, exampleTaskCSV, makeTaskFile, samePortableTask, TASK_PRIORITY_CHOICES, TASK_STATUS_CHOICES, effectiveTaskStatus,
  effectiveTaskPriority, taskPriorityLabel, taskStatusLabel, taskIsActive, setTaskStatus } from '../data/TaskBridge';
import { captureCardEvidence, cardEvidenceCurrent, assertEvidenceForGrade, replaceCardEvidence } from '../data/CardEvidence';
import { CardEvidence, EvidenceArchive } from '../data/WorkspaceModel';
import { EvidenceHit, findKnowledgeEvidence, firstKnowledgeEvidence, evidenceAnswer, MAX_VISIBLE_HITS } from '../data/KnowledgeEvidence';
import { RewardOffer } from '../data/WorkspaceModel';
import { RewardQuote, availableRewards, saveRewardOffer, toggleRewardOffer, quoteReward, commitReward } from '../data/VirtualRewards';
import { gradeReview, isCardDue, moveReview, reviewRevision } from '../data/ReviewSchedule';
import { appendPrerequisite, prerequisitesReady, prerequisiteLabel } from '../data/TaskPrerequisites';
import { armFocus, settleFocus, pauseFocus, resumeFocus, focusMinutesStep, focusRemainingSeconds, focusTaskTitle, focusHistoryLine } from '../data/FocusBridge';
import { Item, LocalStore, Workspace, cloneWorkspace, dayKey, newItem, shiftDay, validDay } from '../data/LocalStore';

import { AgendaDay, MonthCell, MonthWeek, MONTH_WEEKDAYS, weekAgenda, monthAgenda, offsetCalendarMonth } from '../data/WeekAgenda';

import { CalendarFocus, calendarFocusForDay } from '../data/CalendarFocus';

import { ManualStudyDraft, manualStudyOptions, manualStudyPreview, commitManualStudy, StudyBlockMove, isLocalStudyBlock, studyBlockClock, previewStudyMove, commitStudyMove } from '../data/ManualStudy';

@Entry
@Component
struct Index {
  @State data: Workspace = new Workspace();
  @State tab: number = 0;
  @State ready: boolean = false;
  @State busy: boolean = true;
  @State notice: string = '正在读取本机数据…';
  @State title: string = '';
  @State notes: string = '';
  @State icsOpen: boolean = false;
  @State icsText: string = '';
  @State icsDraft: CalendarComparison[] = [];
  @State icsCopies: string[] = [];
  @State backupDraft: StudyBackup | null = null;
  @State backupSummary: string = '';
  @State dueItems: DueItem[] = [];
  @State deadlineTime: string = '';
  @State taskPriority: string = 'normal';
  @State taskStatusDraft: string = 'todo';
  @State prereqDraft: number[] = [];
  private checkedMinute: number = -1;
  @State knowledgeBatch: KnowledgeBatch | null = null;
  @State noteExport: NoteShareSnapshot | null = null;
  @State noteImport: NoteShare | null = null;
  @State openNote: number = 0;
  @State searched: boolean = false;
  @State knowledgeTypo: boolean = false;
  @State knowledgeHits: EvidenceHit[] = [];
  @State canvasToken: string = '';
  @State courses: CourseChoice[] = [];
  @State canvasDraft: CanvasPreview[] = [];
  @State canvasAnnouncements: CanvasAnnouncement[] = [];
  @State canvasPages: CanvasPageChoice[] = [];
  @State canvasModules: CanvasModuleChoice[] = [];
  @State canvasModulePages: CanvasModulePageChoice[] = [];
  @State canvasModuleId: number = 0;
  @State canvasKnowledge: CanvasKnowledge | null = null;
  @State canvasCalendar: CalendarComparison[] = [];
  @State canvasCalendarSummary: string = '';
  @State canvasCalendarNew: number = 0;
  @State canvasCourseId: number = 0;
  @State canvasConnected: boolean = false;
  @State courseName: string = '';
  private canvasSession?: CanvasReadSession;
  @State csvOpen: boolean = false;
  @State csv: string = '';
  @State csvPreview: PortableTask[] = [];
  @State detail: string = '';
  @State date: string = dayKey(new Date());
  @State calendarView: number = 0;
  @State manualOpen: boolean = false;
  @State moveBlock: Item | null = null;
  @State movePreview: StudyBlockMove | null = null;
  @State manualTask: number = 0;
  @State manualDay: string = '';
  @State manualClock: string = '18:00';
  @State manualDuration: number = 30;
  @State manualDraft: ManualStudyDraft | null = null;
  @State manualMessage: string = '';
  @State calendarMonth: string = offsetCalendarMonth(dayKey(new Date()),0);
  @State query: string = '';
  @State edit: number = 0;
  @State reveal: number = 0;
  @State reviewToday: string = dayKey(new Date());
  @State reviewUpcoming: boolean = false;
  @State evidenceDraft: CardEvidence | null = null;
  @State repairCardId: number = 0;
  @State repairEvidence: CardEvidence | null = null;
  @State repairHistoryId: number = 0;
  private repairCardRevision: number = 0;
  @State reviewTarget: number = 0;
  @State reviewDate: string = '';
  private reviewExpected: number = 0;
  @State fixedMoveId: number = 0;
  @State fixedMoveTitle: string = '';
  @State fixedMoveScope: string = 'one';
  @State fixedDayDelta: number = 0;
  @State fixedMinuteDelta: number = 0;
  @State fixedMoveDraft: FixedCourseMove[] = [];
  @State fixedOpen: boolean = false;
  @State fixedTitle: string = '';
  @State fixedDay: string = '';
  @State fixedClock: string = '08:00';
  @State fixedDuration: number = 60;
  @State fixedWeeks: number = 4;
  @State fixedDraft: FixedCourseCandidate[] = [];
  @State draftPlan: LocalPlanDraft | null = null;
  @State planIncluded: number[] = [];
  @State planUndoDraft: Item[] = [];
  @State planTasks: number[] = [];
  @State planWindow: number = 1;
  @State planDuration: number = 60;
  private planStarts: number[] = [540,840,1080];
  private planEnds: number[] = [720,1080,1260];
  private planLabels: string[] = ['09:00–12:00','14:00–18:00','18:00–21:00'];
  @State rewardEditor: boolean = false;
  @State rewardEditing: number = 0;
  @State rewardName: string = '';
  @State rewardDescription: string = '';
  @State rewardPrice: string = '';
  @State rewardPending: RewardQuote | null = null;
  private rewardRevision: number = 0;
  @State selectedMinutes: number = 25;
  @State focusSelection: number = 0;
  @State seconds: number = 0;
  private readonly store: LocalStore = new LocalStore();
  private interval: number = -1;
  private readonly labels: string[] = ['工作台','待办','日历','知识','复习','专注','规划','奖励','Canvas'];
  private readonly green: string = '#246557';
  private readonly ink: string = '#193D33';

  aboutToAppear(): void {
    this.load();
    this.interval = setInterval(() => { this.tick(); }, 700);
  }

  aboutToDisappear(): void {
    clearInterval(this.interval);
    this.resetCanvas();
  }

  async load(): Promise<void> {
    this.busy = true;
    try {
      this.data = await this.store.open(this.getUIContext().getHostContext() as common.UIAbilityContext);
      this.ready = true;
      this.notice = '';
    } catch (_error) {
      this.notice = '读取本机数据失败。未覆盖原数据，请重试。';
    } finally {
      this.busy = false;
    }
    this.tick();
  }

  async save(next: Workspace, message: string): Promise<boolean> {
    if (!this.ready || this.busy) return false;
    this.busy = true;
    try {
      await this.store.save(next);
      this.data = next;
      this.refreshDeadlines(Date.now());
      if (this.searched) this.knowledgeHits = findKnowledgeEvidence(this.data.notes,this.query,this.knowledgeTypo);
      this.notice = message;
      return true;
    } catch (_error) {
      this.notice = '保存失败，旧数据仍保留，请重试。';
      return false;
    } finally {
      this.busy = false;
    }
  }

  go(index: number): void {
    if (this.busy || this.tab === index) return;
    if (this.tab === 8) this.resetCanvas();
    if (this.tab === 7) { this.rewardPending=null; this.rewardEditor=false; }
    this.knowledgeBatch = null;
    this.noteExport = null;
    this.noteImport = null;
    this.openNote = 0;
    this.backupDraft = null;
    this.backupSummary = '';
    this.icsDraft = [];
    this.icsCopies = [];
    this.planUndoDraft = [];
    this.fixedDraft = [];
    this.fixedOpen = false;
    this.fixedMoveId = 0;
    this.fixedMoveDraft = [];
    this.manualOpen = false;
    this.manualDraft = null;
    this.moveBlock = null;
    this.movePreview = null;
    this.tab = index;
    this.notice = '';
    this.clearForm();
  }

  clearForm(): void {
    this.taskPriority = 'normal';
    this.taskStatusDraft = 'todo';
    this.prereqDraft = [];
    this.title = '';
    this.deadlineTime = '';
    this.detail = '';
    this.notes = '';
    this.edit = 0;
    this.reveal = 0;
    this.reviewTarget = 0;
    this.evidenceDraft = null;
    this.repairCardId=0;
    this.repairEvidence=null;
    this.repairHistoryId=0;
  }

  list(data: Workspace, screen: number): Item[] {
    if (screen === 1) return data.tasks;
    if (screen === 2) return data.events;
    if (screen === 3) return data.notes;
    return data.cards;
  }

  async saveEntry(): Promise<void> {
    if (this.busy || !this.ready) return;
    const screen = this.tab;
    let title = this.title.trim();
    const detail = this.detail.trim();
    if (!title || title.length > 80 || detail.length > (screen === 3 ? 40000 : 1400)) {
      this.notice = '标题必填，正文超过本页限制。';
      return;
    }
    if ((screen === 2 || (screen === 1 && detail !== '')) &&
        !validDay(screen === 2 ? this.date : detail)) {
      this.notice = '请输入有效日期：YYYY-MM-DD。';
      return;
    }
    let dueMinute = -1;
    let taskDraft: PortableTask | null = null;
    if (screen === 1) {
      try { dueMinute = toDueMinute(detail,this.deadlineTime.trim()); }
      catch (error) { this.notice = error instanceof Error ? error.message : '无效的截止时间。'; return; }
      try {
        taskDraft = taskInput(title,this.notes,detail,dueMinute,this.taskPriority);
        title = taskDraft.title;
      } catch (_error) { this.notice = '待办的标题、备注、优先级或截止日期无效。'; return; }
    }
    if (screen === 4 && !detail) { this.notice = '请填写答案。'; return; }
    const next = cloneWorkspace(this.data);
    const rows = this.list(next,screen);
    if (this.edit === 0 && rows.length >= 300) { this.notice = '此类记录最多 300 条。'; return; }
    let item: Item | undefined = rows.find((row: Item): boolean => row.id === this.edit);
    if (this.edit !== 0 && !item) { this.notice = '此记录已变化，请重新选择。'; return; }
    if (screen===2 && item && isLocalStudyBlock(item)) {this.notice='请用“改期本段”调整执行时段。';return;}
    const evidence=this.evidenceDraft;
    if (screen===4 && this.edit===0 && evidence && !cardEvidenceCurrent(evidence,next.notes)) {
      this.notice='来源已变化，未保存卡片，请重新选择原文。';
      return;
    }
    if (screen===3 && item && (item.title!==title||item.detail!==detail)) item.knowledgeRevision=(item.knowledgeRevision??0)+1;
    const date = screen === 1 ? detail : screen === 2 ? this.date : dayKey(new Date());
    if (!item) {
      item = newItem(next,title,screen === 1 ? this.notes.trim() : detail,date);
      if (screen===4 && evidence) item.cardEvidence=evidence;
      rows.unshift(item);
    } else {
      item.title = title;
      item.detail = screen === 1 ? this.notes.trim() : detail;
      if (screen === 1 || screen === 2) item.date = date;
      if (screen === 2 && next.planUndo?.some(r=>r.id===this.edit)) next.planUndo=[];
    }
    if (screen === 4 && this.edit !== 0) item.reviewRevision = reviewRevision(item)+1;
    if (screen === 1 && taskDraft !== null) {
      item.detail = taskDraft.description;
      item.date = taskDraft.date;
      item.dueMinute = taskDraft.dueMinute;
      item.priority = taskDraft.priority;
      if (this.edit !== 0) item.prerequisiteIds = this.prereqDraft.slice();
      try { setTaskStatus(next,item,this.taskStatusDraft); }
      catch (_error) { this.notice = '待办状态无效。'; return; }
      this.draftPlan = null;
      this.planTasks = this.planTasks.filter((id:number):boolean => eligibleLocalPlan(next).some(r=>r.id===id));
    }
    if (await this.save(next,'已保存到本机')) this.clearForm();
  }

  editEntry(item: Item): void {
    this.evidenceDraft=null;
    this.edit = item.id;
    this.title = item.title;
    this.detail = this.tab === 1 ? item.date : item.detail;
    this.notes = this.tab === 1 ? item.detail : '';
    this.deadlineTime = this.tab === 1 ? dueTimeLabel(item.dueMinute) : '';
    if (this.tab === 1) {
      this.taskPriority = effectiveTaskPriority(item);
      this.taskStatusDraft = effectiveTaskStatus(item);
      this.prereqDraft = (item.prerequisiteIds ?? []).slice();
    }
  }

  prereqCandidates(): Item[] {
    return this.data.tasks.filter((r:Item):boolean=>r.id!==this.edit && !this.prereqDraft.includes(r.id));
  }

  prereqOptions(): SelectOption[] {
    return this.prereqCandidates().map((task:Item):SelectOption=>({value:task.title}));
  }

  selectPrerequisite(index: number): void {
    const candidate=this.prereqCandidates()[index];
    if (!candidate || this.busy) return;
    try {
      this.prereqDraft=appendPrerequisite(this.data.tasks,this.edit,this.prereqDraft,candidate.id);
      this.notice='';
    } catch (error) {
      this.notice=error instanceof Error ? error.message : '未添加前置待办。';
    }
  }

  async pickFile(): Promise<void> {
    if (this.busy || !this.ready || (this.tab !== 1 && this.tab !== 2)) return;
    const screen = this.tab;
    this.busy = true;
    try {
      const picked = await selectText(this.getUIContext().getHostContext() as common.UIAbilityContext,
        screen === 1 ? ['.csv'] : ['.ics'],screen === 1 ? MAX_TASK_CSV_BYTES : CALENDAR_FILE_MAX_BYTES);
      if (!picked || this.tab !== screen) return;
      if (screen === 1) {
        this.csvOpen = true;
        this.csv = '';
        this.previewCSV(picked.text);
      } else {
        this.icsOpen = true;
        this.icsText = '';
        this.previewICS(picked.text);
      }
    } catch (error) {
      this.notice = error instanceof Error ? error.message : '无法读取选中的文件。';
    } finally { this.busy = false; }
  }

  async pickKnowledgeBatch(): Promise<void> {
    if (!this.ready || this.busy || this.tab !== 3) return;
    const previous = this.knowledgeBatch;
    const count = previous ? previous.files.length : 0;
    if (count >= KNOWLEDGE_BATCH_LIMIT) return;
    this.busy = true;
    try {
      const files = await selectTexts(this.getUIContext().getHostContext() as common.UIAbilityContext,
        ['.md','.txt','.srt','.vtt','.html','.htm','.eml','.tex','.latex'],KNOWLEDGE_BATCH_LIMIT-count);
      if (!files.length || this.tab !== 3) return;
      const prepared: KnowledgeFile[] = previous ? previous.files.slice() : [];
      for (const picked of files) {
        try { prepared.push(prepareKnowledge(picked.name,picked.suffix,picked.text)); }
        catch (error) {
          const message = error instanceof Error ? error.message : '不支持的知识文件。';
          throw Error(picked.name + '：' + message + ' 整批未导入。');
        }
      }
      this.knowledgeBatch = planKnowledgeBatch(this.data,prepared,dayKey(new Date()));
      this.notice = '预览选中的文件；确认后才写入本机。';
    } catch (error) {
      this.notice = error instanceof Error ? error.message : '读取失败，未导入任何文件。';
    } finally { this.busy = false; }
  }

  async saveKnowledgeBatch(): Promise<void> {
    if (!this.knowledgeBatch || this.busy || this.tab !== 3) return;
    const preview = this.knowledgeBatch;
    try {
      const plan = planKnowledgeBatch(this.data,preview.files,dayKey(new Date()));
      if (plan.accepted !== preview.accepted || plan.duplicates !== preview.duplicates) {
        this.knowledgeBatch = plan;
        this.notice = '本机内容已变化，请核对新预览后确认。';
        return;
      }
      if (!plan.accepted) return;
      if (await this.save(plan.data,'已保存 ' + plan.accepted + ' 份，跳过相同正文 ' + plan.duplicates + ' 份。')) {
        this.knowledgeBatch = null;
        const saved=plan.data.notes.find(n=>n.id===plan.firstId);
        this.openNote = saved && isLatexFile(saved.sourceFile ?? '') ? 0 : plan.firstId;
        this.clearEvidence();
      }
    } catch (error) {
      this.notice = error instanceof Error ? error.message : '整批未导入。';
    }
  }

  resetCanvas(): void {
    this.clearCanvasCalendar();
    if (this.canvasSession) {
      try { this.canvasSession.close(); } catch (_error) { /* no credential logging */ }
    }
    this.canvasSession = undefined;
    this.canvasConnected = false;
    this.canvasToken = '';
    this.courses = [];
    this.canvasDraft = [];
    this.canvasAnnouncements = [];
    this.canvasPages = [];
    this.canvasModules = [];
    this.canvasModulePages = [];
    this.canvasModuleId = 0;
    this.canvasKnowledge = null;
    this.canvasCourseId = 0;
    this.courseName = '';
  }

  async connectCanvas(): Promise<void> {
    if (this.busy || !this.canvasToken.trim()) return;
    const token = this.canvasToken;
    this.resetCanvas();
    this.busy = true;
    this.notice = '正通过 HTTPS 只读读取本人课程…';
    try {
      this.canvasSession = new CanvasReadSession(token);
      this.courses = await this.canvasSession.courses();
      this.canvasConnected = true;
      this.notice = '读取 ' + this.courses.length + ' 门课程（当前有效课程）。';
    } catch (error) {
      this.resetCanvas();
      this.notice = error instanceof Error ? error.message : 'Canvas 连接失败。';
    } finally { this.busy = false; }
  }

  async selectCourse(course: CourseChoice): Promise<void> {
    const session = this.canvasSession;
    if (!session || this.busy) return;
    this.busy = true;
    this.canvasDraft = [];
    this.courseName = course.name;
    this.clearCanvasCalendar();
    this.canvasCourseId = course.id;
    this.canvasAnnouncements = [];
    this.canvasPages = [];
    this.canvasModules = [];
    this.canvasModulePages = [];
    this.canvasModuleId = 0;
    this.canvasKnowledge = null;
    try {
      this.canvasDraft = await session.assignments(course.id);
      this.notice = '预览 ' + this.canvasDraft.length + ' 个作业，尚未写入待办。';
    } catch (error) {
      this.resetCanvas();
      this.notice = error instanceof Error ? error.message : 'Canvas 读取失败。';
    } finally { this.busy = false; }
  }

  clearCanvasCalendar(): void {
    this.canvasCalendar=[];
    this.canvasCalendarSummary='';
    this.canvasCalendarNew=0;
  }

  async previewCanvasCalendar(course: CourseChoice): Promise<void> {
    const session=this.canvasSession;
    if(!session||this.busy) return;
    this.busy=true;
    this.canvasCourseId=course.id;
    this.courseName=course.name;
    this.canvasDraft=[];
    this.canvasAnnouncements = [];
    this.canvasPages=[];
    this.canvasModules=[];
    this.canvasModulePages=[];
    this.canvasModuleId=0;
    this.canvasKnowledge=null;
    this.clearCanvasCalendar();
    try {
      const reply=await session.readCourseCalendar(course.id,dayKey(new Date()));
      this.canvasCalendar=compareCalendar(this.data.events,reply.entries);
      this.canvasCalendarNew=this.canvasCalendar.filter(r=>r.kind==='new').length;
      const dup=this.canvasCalendar.filter(r=>r.kind==='duplicate').length;
      this.canvasCalendarSummary=reply.from+' 至 '+reply.through+'：可新增 '+this.canvasCalendarNew+'、重复 '+dup+
        '、冲突保留 '+(this.canvasCalendar.length-this.canvasCalendarNew-dup)+'、未支持 '+reply.skipped+'。';
      this.notice='确认后才新增本机日历，已存在的日程不会覆盖。';
    } catch (error) { this.notice=error instanceof Error ? error.message : '未读取课程日历。'; }
    finally {this.busy=false;}
  }

  async saveCanvasCalendar(): Promise<void> {
    if(this.busy||!this.canvasSession||this.canvasCalendarNew<1) return;
    try {
      const applied=applyCalendar(this.data,this.canvasCalendar,[]);
      if(await this.save(applied.data,'已新增 '+applied.added+' 条本机课程日程。')){
        this.date=applied.first;
        this.clearCanvasCalendar();
      }
    } catch (error) {
      this.clearCanvasCalendar();
      this.notice=error instanceof Error ? error.message : '未保存课程日历。';
    }
  }

  async listCanvasAnnouncements(course: CourseChoice): Promise<void> {
    const session = this.canvasSession;
    if (!session || this.busy) return;
    this.busy = true;
    this.canvasCourseId = course.id;
    this.courseName = course.name;
    this.clearCanvasCalendar();
    this.canvasDraft = [];
    this.canvasPages = [];
    this.canvasModules = [];
    this.canvasModulePages = [];
    this.canvasModuleId = 0;
    this.canvasKnowledge = null;
    this.canvasAnnouncements = [];
    try {
      const list = await session.announcements(course.id);
      if (this.canvasSession !== session) return;
      this.canvasAnnouncements = list.entries;
      this.notice = '最近 30 天：可预览 ' + list.entries.length + ' 条公告，跳过 ' + list.skipped + ' 条。未写入。';
    } catch (error) { this.notice = error instanceof Error ? error.message : '课程公告未读取，未导入。'; }
    finally { this.busy = false; }
  }

  previewCanvasAnnouncement(id: number): void {
    if (this.busy || !this.canvasSession) return;
    const selected = this.canvasAnnouncements.find(a=>a.id===id);
    if (!selected) return;
    this.canvasKnowledge = selected;
    this.notice = '已预览公告纯文本。只有确认才保存，不会读取评论或下载附件。';
  }

  async previewCanvasSyllabus(course: CourseChoice): Promise<void> {
    const session=this.canvasSession;
    if (!session || this.busy) return;
    this.busy=true;
    this.canvasCourseId=course.id;
    this.courseName=course.name;
    this.clearCanvasCalendar();
    this.canvasDraft=[];
    this.canvasAnnouncements = [];
    this.canvasPages=[];
    this.canvasModules=[];
    this.canvasModulePages=[];
    this.canvasModuleId=0;
    this.canvasKnowledge=null;
    try {
      this.canvasKnowledge=await session.readSyllabus(course.id);
      this.notice='只预览所选课程的大纲纯文本；确认后才保存到本机。';
    } catch (error) { this.notice=error instanceof Error ? error.message : '无法读取大纲。'; }
    finally { this.busy=false; }
  }

  async listCanvasPages(course: CourseChoice): Promise<void> {
    const session = this.canvasSession;
    if (!session || this.busy) return;
    this.busy = true;
    this.canvasCourseId = course.id;
    this.courseName = course.name;
    this.clearCanvasCalendar();
    this.canvasAnnouncements = [];
    this.canvasPages = [];
    this.canvasModules = [];
    this.canvasModulePages = [];
    this.canvasModuleId = 0;
    this.canvasKnowledge = null;
    this.canvasDraft = [];
    try {
      this.canvasPages = await session.pages(this.canvasCourseId);
      this.notice = '读取 ' + this.canvasPages.length + ' 个已发布页面。请选择一页查看正文。';
    } catch (error) { this.notice = error instanceof Error ? error.message : '读取失败。'; }
    finally { this.busy = false; }
  }

  async listCanvasModules(course: CourseChoice): Promise<void> {
    const session = this.canvasSession;
    if (!session || this.busy) return;
    this.busy = true;
    this.canvasCourseId = course.id;
    this.courseName = course.name;
    this.clearCanvasCalendar();
    this.canvasDraft = [];
    this.canvasAnnouncements = [];
    this.canvasPages = [];
    this.canvasKnowledge = null;
    this.canvasModules = [];
    this.canvasModulePages = [];
    this.canvasModuleId = 0;
    try {
      this.canvasModules = await session.modules(course.id);
      this.notice = '读取 ' + this.canvasModules.length + ' 个当前可读模块。请选择一个查看已发布页面。';
    } catch (error) { this.notice = error instanceof Error ? error.message : '无法读取课程模块。'; }
    finally { this.busy = false; }
  }

  async listCanvasModulePages(module: CanvasModuleChoice): Promise<void> {
    const session = this.canvasSession;
    if (!session || this.busy || this.canvasCourseId < 1) return;
    this.busy = true;
    this.canvasModuleId = module.id;
    this.canvasModulePages = [];
    this.canvasKnowledge = null;
    try {
      this.canvasModulePages = await session.modulePages(this.canvasCourseId,module.id);
      this.notice = '模块「' + module.name + '」有 ' + this.canvasModulePages.length + ' 个可读页面。';
    } catch (error) { this.notice = error instanceof Error ? error.message : '无法核对模块页面。'; }
    finally { this.busy = false; }
  }

  async previewCanvasModulePage(page: CanvasModulePageChoice): Promise<void> {
    const session = this.canvasSession;
    if (!session || this.busy || this.canvasCourseId < 1 || this.canvasModuleId < 1) return;
    this.busy = true;
    this.canvasKnowledge = null;
    try {
      this.canvasKnowledge = await session.readModulePage(this.canvasCourseId,this.canvasModuleId,page.itemId);
      this.notice = '只预览纯文本；确认后才保存到本机知识。';
    } catch (error) { this.notice = error instanceof Error ? error.message : '模块页面未读取，未导入。'; }
    finally { this.busy = false; }
  }

  async previewCanvasPage(page: CanvasPageChoice): Promise<void> {
    const session = this.canvasSession;
    if (!session || this.busy || this.canvasCourseId < 1) return;
    this.busy = true;
    this.canvasKnowledge = null;
    try {
      this.canvasKnowledge = await session.readPage(this.canvasCourseId,page.id);
      this.notice = '只预览纯文本；不会加载图片、附件或打开页面内链接。';
    } catch (error) { this.notice = error instanceof Error ? error.message : '页面未读取，未导入。'; }
    finally { this.busy = false; }
  }

  async saveCanvasPage(): Promise<void> {
    const draft = this.canvasKnowledge;
    if (!draft || this.busy) return;
    if (this.data.notes.some((note:Item):boolean => note.sourceWeb === draft.source && note.detail === draft.text)) {
      this.notice = '相同来源和正文已入库，未重复保存。';
      return;
    }
    if (this.data.notes.length >= 300 ||
        this.data.notes.reduce((sum:number,note:Item):number => sum+note.detail.length,0)+draft.text.length > 750000) {
      this.notice = '本机知识库空间不足，未导入。';
      return;
    }
    const next = cloneWorkspace(this.data);
    const note = newItem(next,draft.title,draft.text,dayKey(new Date()));
    note.sourceWeb = draft.source;
    next.notes.unshift(note);
    if (await this.save(next,'已保存纯文本及来源，旧版本未覆盖。')) this.canvasKnowledge = null;
  }

  async saveCanvas(): Promise<void> {
    if (this.canvasDraft.length === 0) return;
    const next = cloneWorkspace(this.data);
    let added: number = 0;
    try {
      for (const a of this.canvasDraft) {
        if (next.tasks.some((row: Item): boolean => row.canvasKey === a.sourceKey)) continue;
        const row = newItem(next,a.title,'Canvas · ' + this.courseName,'');
        if (a.dueAt) {
          const parts = ianaParts(new Date(a.dueAt),deviceTimeZone());
          row.date = parts[0].toString().padStart(4,'0') + '-' + parts[1].toString().padStart(2,'0') + '-' + parts[2].toString().padStart(2,'0');
          row.dueMinute = parts[3]*60 + parts[4];
        }
        row.canvasKey = a.sourceKey;
        next.tasks.push(row);
        added++;
      }
    } catch (_error) { this.notice = '无法安全转换截止时区，未导入。'; return; }
    if (next.tasks.length > 300) { this.notice = '待办空间不足，未导入任何记录。'; return; }
    const result = '新增 ' + added + ' · 已有 ' + (this.canvasDraft.length-added) + '（保留本机版本）';
    if (await this.save(next,result)) this.canvasDraft = [];
  }

  async exportCalendar(): Promise<void> {
    if (!this.ready || this.busy) return;
    this.busy = true;
    try {
      const draft = makeCalendarFile(this.data.events);
      const name = await saveCalendarFile(this.getUIContext().getHostContext() as common.UIAbilityContext,draft.text);
      if (name) this.notice = '已导出 ' + draft.count + ' 条本机日程至 ' + name + '（未加密）。';
    } catch (error) {
      this.notice = error instanceof Error ? error.message : '未能保存日历 ICS。';
    } finally { this.busy = false; }
  }

  previewICS(text: string = this.icsText): void {
    this.icsDraft = [];
    this.icsCopies = [];
    try {
      this.icsDraft = compareCalendar(this.data.events,readCalendar(text));
      this.notice = this.icsSummary();
    } catch (error) {
      this.notice = error instanceof Error ? error.message : '日历文本不受支持，未导入。';
    }
  }

  icsSummary(): string {
    return '新增 ' + this.icsDraft.filter((d: CalendarComparison): boolean => d.kind === 'new').length +
      ' · 重复 ' + this.icsDraft.filter((d: CalendarComparison): boolean => d.kind === 'duplicate').length +
      ' · 冲突 ' + this.icsDraft.filter((d: CalendarComparison): boolean => d.kind === 'conflict').length;
  }

  toggleICSCopy(uid: string): void {
    this.icsCopies = this.icsCopies.includes(uid) ?
      this.icsCopies.filter((value: string): boolean => value !== uid) : this.icsCopies.concat([uid]);
  }

  async importICS(): Promise<void> {
    if (this.icsDraft.length === 0 || this.busy) return;
    try {
      const out = applyCalendar(this.data,this.icsDraft,this.icsCopies);
      if (out.added === 0) { this.notice = '没有选择可新增的日程，旧记录未改动。'; return; }
      const result = '新增 ' + out.added + '（独立副本 ' + out.copies + '），旧记录未改动。';
      if (await this.save(out.data,result)) {
        this.icsDraft = [];
        this.icsCopies = [];
        this.icsText = '';
        this.icsOpen = false;
        this.date = out.first;
        this.clearForm();
      }
    } catch (error) {
      this.notice = error instanceof Error ? error.message : '日历写入失败，旧记录未改动。';
    }
  }

  previewCSV(text: string = this.csv): void {
    this.csvPreview = [];
    try {
      this.csvPreview = readPortableTasks(text);
      this.notice = '已验证 ' + this.csvPreview.length + ' 条，确认后才写入。';
    } catch (error) {
      this.notice = error instanceof Error ? error.message : 'CSV 无效，请使用桌面导出模板。';
    }
  }

  async exportCSV(): Promise<void> {
    if (!this.ready || this.busy) return;
    this.busy = true;
    try {
      const draft = makeTaskFile(this.data.tasks);
      const name = await saveTaskFile(this.getUIContext().getHostContext() as common.UIAbilityContext,draft.csv);
      if (name) this.notice = '已导出 ' + draft.count + ' 条个人待办至 ' + name +
        '；未含 Canvas 作业 ' + draft.excluded + ' 条。';
    } catch (error) {
      this.notice = error instanceof Error ? error.message : '未能保存待办 CSV。';
    } finally { this.busy = false; }
  }

  async importCSV(): Promise<void> {
    if (this.csvPreview.length === 0) return;
    const next = cloneWorkspace(this.data);
    const imported: PortableTask[] = [];
    for (const draft of this.csvPreview) {
      const exists = next.tasks.some((r: Item): boolean => samePortableTask(r,draft));
      if (exists) continue;
      const row = newItem(next,draft.title,draft.description,draft.date);
      row.dueMinute = draft.dueMinute;
      row.priority = draft.priority;
      row.status = draft.status;
      row.done = draft.status === 'completed';
      row.checks = row.done ? 1 : 0;
      next.tasks.push(row);
      imported.push(draft);
    }
    if (next.tasks.length > 300) { this.notice = '待办空间不足，未导入任何记录。'; return; }
    const skipped = this.csvPreview.length - imported.length;
    if (await this.save(next,'导入 ' + imported.length + ' 条，跳过重复 ' + skipped + ' 条。')) {
      this.csv = '';
      this.csvPreview = [];
      this.csvOpen = false;
    }
  }

  taskMeta(item: Item): string {
    const minute = item.dueMinute ?? -1;
    const time = minute >= 0 ? Math.floor(minute/60).toString().padStart(2,'0') + ':' +
      (minute%60).toString().padStart(2,'0') : '';
    return [time,'优先级：' + taskPriorityLabel(effectiveTaskPriority(item)),taskStatusLabel(effectiveTaskStatus(item))].filter((s: string): boolean => s !== '').join(' · ');
  }

  async toggle(item: Item): Promise<void> {
    const next = cloneWorkspace(this.data);
    const row = next.tasks.find((r: Item): boolean => r.id === item.id);
    if (!row) return;
    setTaskStatus(next,row,taskIsActive(row) ? 'completed' : 'todo');
    if (await this.save(next,row.done ? '已完成' : '已恢复为待办')) {
      this.draftPlan = null;
      if (!taskIsActive(row)) this.planTasks = this.planTasks.filter((id:number):boolean => id!==row.id);
    }
  }

  beginEvidenceRepair(card: Item): void {
    this.repairCardId=this.repairCardId===card.id ? 0 : card.id;
    this.repairCardRevision=reviewRevision(card);
    this.repairEvidence=null;
    this.repairHistoryId=0;
    this.reviewTarget=0;
    this.reveal=0;
  }

  repairSources(): Item[] {
    return this.data.notes.filter((r:Item):boolean=>r.detail.trim().length>0);
  }

  repairOptions(): SelectOption[] {
    return this.repairSources().map((r:Item):SelectOption=>({value:r.title}));
  }

  previewEvidenceRepair(index: number): void {
    const note=this.repairSources()[index];
    this.repairEvidence=null;
    if(!note||this.busy) return;
    try {
      this.repairEvidence=captureCardEvidence(firstKnowledgeEvidence(note));
      this.notice='';
    } catch (error) { this.notice=error instanceof Error ? error.message : '未预览到原文。'; }
  }

  async confirmEvidenceRepair(): Promise<void> {
    const draft=this.repairEvidence;
    if(!draft||this.busy) return;
    const next=cloneWorkspace(this.data);
    const card=next.cards.find((r:Item):boolean=>r.id===this.repairCardId);
    if(!card) {this.notice='卡片已经不存在。';return;}
    try {
      replaceCardEvidence(card,next.notes,draft,this.repairCardRevision,true,Date.now());
      if(await this.save(next,'已更换原文，问答和复习进度未改。')){
        this.repairCardId=0;this.repairEvidence=null;this.repairHistoryId=card.id;
      }
    } catch (error) {this.notice=error instanceof Error ? error.message : '未更换引用。';}
  }

  async grade(item: Item, remembered: boolean): Promise<void> {
    if (this.busy) return;
    const next = cloneWorkspace(this.data);
    const row = next.cards.find((r: Item): boolean => r.id === item.id);
    if (!row) return;
    try {
      assertEvidenceForGrade(row,next.notes);
      gradeReview(row,reviewRevision(item),remembered,dayKey(new Date()));
      if (await this.save(next,'下次复习：' + row.date)) { this.reveal = 0; this.reviewTarget = 0; }
    } catch (error) { this.notice=error instanceof Error ? error.message : '未记录评分。'; }
  }

  chooseReviewDate(item: Item): void {
    this.reviewTarget=item.id;
    this.reviewExpected=reviewRevision(item);
    this.reviewDate=item.date < this.reviewToday ? this.reviewToday : item.date;
    this.reveal=0;
  }

  offsetReviewDate(delta: number): void {
    const target=shiftDay(this.reviewDate,delta);
    if (validDay(target) && target>=this.reviewToday) this.reviewDate=target;
  }

  async changeReviewDate(id: number, expected: number, date: string): Promise<void> {
    if (this.busy) return;
    const next=cloneWorkspace(this.data);
    const row=next.cards.find((r:Item):boolean=>r.id===id);
    if (!row) { this.notice='卡片不再可用。'; return; }
    try {
      moveReview(row,expected,date,dayKey(new Date()));
      if (await this.save(next,'下次复习：'+date)) { this.reviewTarget=0; this.reveal=0; }
    } catch (error) { this.notice=error instanceof Error ? error.message : '未改期。'; }
  }

  choosePlanTask(id: number): void {
    if (!this.planTasks.includes(id) && this.planTasks.length >= 12) { this.notice = '每次最多选择 12 项任务。'; return; }
    this.planTasks = this.planTasks.includes(id) ? this.planTasks.filter((v:number):boolean=>v!==id) : this.planTasks.concat([id]);
    this.draftPlan = null;
  }

  makePlan(): void {
    this.planUndoDraft = [];
    this.planIncluded = [];
    this.draftPlan = null;
    try {
      this.draftPlan = previewLocalPlan(this.data,this.planTasks,this.planStarts[this.planWindow],
        this.planEnds[this.planWindow],this.planDuration,Date.now());
      this.planIncluded = Array.from(new Set<number>(this.draftPlan.blocks.map(b=>b.taskId)));
      this.notice = '只预览，尚未写入日历。';
    } catch (error) { this.notice = error instanceof Error ? error.message : '无法生成草稿。'; }
  }

  previewPlanUndo(): void {
    if (this.busy) return;
    this.planUndoDraft=[];
    try {
      this.planUndoDraft=previewLocalPlanUndo(this.data,Date.now());
      this.draftPlan=null;
      this.notice='请检查即将撤回的本机学习日程。';
    } catch (error) { this.notice=error instanceof Error ? error.message : '无法预览撤回。'; }
  }

  async applyPlanUndo(): Promise<void> {
    if (this.busy || !this.planUndoDraft.length) return;
    try {
      const next=undoLocalPlan(this.data,this.planUndoDraft,Date.now(),true);
      if (await this.save(next,'已撤回 '+this.planUndoDraft.length+' 段学习日程，其他记录不变。')) {
        this.planUndoDraft=[];
        this.draftPlan=null;
      }
    } catch (error) {
      this.planUndoDraft=[];
      this.notice = error instanceof Error ? error.message : '未撤回。';
    }
  }

  applyPlanChoice(id:number): void {
    if (this.busy || !this.draftPlan?.blocks.some(b=>b.taskId===id)) return;
    this.planIncluded=this.planIncluded.includes(id) ?
      this.planIncluded.filter(v=>v!==id) : this.planIncluded.concat([id]);
  }

  async applyPlan(): Promise<void> {
    const draft = this.draftPlan;
    if (!draft || this.busy) return;
    try {
      const next = commitLocalPlan(this.data,draft,this.planTasks,this.planStarts[this.planWindow],
        this.planEnds[this.planWindow],this.planDuration,Date.now(),this.planIncluded);
      const count = draft.blocks.filter(b=>this.planIncluded.includes(b.taskId)).length;
      if (await this.save(next,'已新增 ' + count + ' 段学习日程，原待办和截止时间未修改。')) {
        this.draftPlan = null;
        this.planTasks = [];
      }
    } catch (error) {
      this.draftPlan = null;
      this.notice = error instanceof Error ? error.message : '未写入日历。';
    }
  }

  focusChoices(): SelectOption[] {
    const options: SelectOption[] = [{value:'不关联待办'}];
    this.data.tasks.filter((task: Item): boolean => taskIsActive(task)).forEach((task: Item) => {
      options.push({value:task.title});
    });
    return options;
  }

  async startFocus(): Promise<void> {
    if (this.busy || this.data.focusEnd > 0) return;
    const next = cloneWorkspace(this.data);
    try {
      armFocus(next,this.selectedMinutes,this.focusSelection,Date.now());
      if (await this.save(next,'专注已开始')) this.tick();
    } catch (error) {
      this.focusSelection = 0;
      this.notice = error instanceof Error ? error.message : '未开始专注。';
    }
  }

  async toggleFocusPause(): Promise<void> {
    if (this.busy || this.data.focusEnd === 0) return;
    const next = cloneWorkspace(this.data);
    const now = Date.now();
    const paused = (next.focusPausedAt ?? 0) > 0;
    try {
      if (paused) resumeFocus(next,now);
      else pauseFocus(next,now);
      if (await this.save(next,paused ? '已继续专注。' : '已暂停，离开应用也不会消耗剩余时间。')) this.tick();
    } catch (error) {
      this.notice = error instanceof Error ? error.message : '没有改变专注状态。';
    }
  }

  refreshDeadlines(now: number): void {
    this.reviewToday=dayKey(new Date(now));
    this.checkedMinute = Math.floor(now/60000);
    this.dueItems = pendingDeadlines(this.data.tasks,now,dayKey(new Date(now)));
  }

  tick(): void {
    if (!this.ready) return;
    const now = Date.now();
    if (this.checkedMinute !== Math.floor(now/60000)) this.refreshDeadlines(now);
    this.seconds = focusRemainingSeconds(this.data,now);
    if (!this.busy && this.data.focusEnd > 0 && !this.data.focusPausedAt && this.seconds === 0) this.finishFocus(false);
  }

  async finishFocus(requestedStop: boolean): Promise<void> {
    if (this.busy || this.data.focusEnd === 0) return;
    const next = cloneWorkspace(this.data);
    const entry = settleFocus(next,Date.now(),requestedStop);
    if (!entry) {
      if (requestedStop) this.notice = '未结束，请检查本机时间后重试。';
      return;
    }
    const message = entry.done ? '专注完成，已记入历史和积分。' : '提前结束，已记入历史，不计积分。';
    if (await this.save(next,message)) this.seconds = 0;
  }

  startRewardEditor(row?: RewardOffer): void {
    this.rewardEditing=row?.id ?? 0;
    this.rewardRevision=row?.revision ?? 0;
    this.rewardName=row?.title ?? '';
    this.rewardDescription=row?.detail ?? '';
    this.rewardPrice=row ? row.cost.toString() : '';
    this.rewardEditor=true;
    this.rewardPending=null;
  }

  async storeReward(): Promise<void> {
    if (this.busy) return;
    const next=cloneWorkspace(this.data);
    try {
      saveRewardOffer(next,this.rewardEditing,this.rewardRevision,this.rewardName,this.rewardDescription,this.rewardPrice);
      if (await this.save(next,'已保存本机奖励。')) this.rewardEditor=false;
    } catch (error) { this.notice=error instanceof Error ? error.message : '未保存奖励。'; }
  }

  async toggleReward(row: RewardOffer): Promise<void> {
    if (this.busy) return;
    const next=cloneWorkspace(this.data);
    try {
      toggleRewardOffer(next,row.id,row.revision);
      if (await this.save(next,row.active ? '已停用奖励。' : '已启用奖励。')) this.rewardPending=null;
    } catch (error) { this.notice=error instanceof Error ? error.message : '未修改奖励。'; }
  }

  prepareReward(id: number): void {
    if (this.busy) return;
    try { this.rewardPending=quoteReward(this.data,id);this.rewardEditor=false;this.notice=''; }
    catch (error) { this.notice=error instanceof Error ? error.message : '无法准备兑换。'; }
  }

  async redeemReward(): Promise<void> {
    const quote=this.rewardPending;
    if (this.busy || !quote) return;
    const next=cloneWorkspace(this.data);
    try {
      commitReward(next,quote,Date.now());
      if (await this.save(next,'兑换已记入本机历史。')) this.rewardPending=null;
    } catch (error) {
      this.rewardPending=null;
      this.notice=error instanceof Error ? error.message : '未兑换。';
    }
  }

  shown(): Item[] {
    const today = dayKey(new Date());
    if (this.tab === 2) return this.data.events.filter((r: Item): boolean => r.date === this.date);
    if (this.tab === 3) return this.data.notes;
    if (this.tab === 4) return this.data.cards.filter((r: Item): boolean => isCardDue(r,this.reviewToday) !== this.reviewUpcoming)
      .sort((a: Item,b: Item):number=>a.date.localeCompare(b.date)||a.id-b.id);
    return this.data.tasks;
  }

  @Builder nav(index: number) {
    Button(this.labels[index],{type:ButtonType.Normal})
      .height(38).fontSize(14).layoutWeight(1).borderRadius(9)
      .fontColor(this.tab === index ? '#FFFFFF' : this.ink)
      .backgroundColor(this.tab === index ? this.green : '#E2EFE6')
      .onClick(() => { this.go(index); })
  }

  noteText(item:Item): string {
    if (this.tab !== 3) return item.detail;
    if (isLatexFile(item.sourceFile ?? '') && this.openNote !== item.id) {
      return localLatexReading(item.detail).slice(0,280);
    }
    return this.openNote === item.id ? item.detail : item.detail.slice(0,280);
  }

  importExcerpt(file: KnowledgeFile): string {
    const content=isLatexFile(file.name) ? localLatexReading(file.body) : file.body;
    return content.slice(0,140)+(content.length>140?'…':'');
  }

  @Builder row(item: Item) {
    Column({space:7}) {
      Text(((this.tab === 1 ? effectiveTaskStatus(item) === 'completed' : item.done) ? '✓  ' : '') + item.title).fontSize(17).fontWeight(FontWeight.Medium).fontColor(this.ink)
      if (this.tab !== 4 && item.detail) {
        Text(this.noteText(item))
          .fontSize(14).fontColor('#375749')
      }
      if (this.tab === 2 && canMoveFixedSeries(item)) {
        Button('调整固定课程时间').fontSize(12).backgroundColor('#5D7667').enabled(!this.busy)
          .onClick(()=>{this.startFixedMove(item);})
      }
      if (this.tab === 3 && item.sourceFile) { Text('原文件：' + item.sourceFile).fontSize(12).fontColor('#375749') }
      if (this.tab === 3 && item.sourceWeb) { Text('课程来源：' + item.sourceWeb).fontSize(12).fontColor('#375749') }
      if (this.tab === 2 && (item.eventStart ?? -1) >= 0) {
        Text(eventTime(item.eventStart,item.eventDuration)).fontSize(14).fontColor(this.ink)
        if (item.eventLocation) { Text(item.eventLocation).fontSize(13).fontColor('#375749') }
      }
      if (item.date) { Text(item.date).fontSize(12).fontColor('#375749') }
      if (this.tab === 1) { Text(this.taskMeta(item)).fontSize(12).fontColor('#375749') }
      if (this.tab===4 && item.cardEvidence) {
        if (!cardEvidenceCurrent(item.cardEvidence,this.data.notes)) {
          Text('原文已变更或不可用，暂不能评分。').fontSize(13).fontColor('#923E30')
        }
        if (this.reveal===item.id) {
          Text('原文快照：'+item.cardEvidence.excerpt).fontSize(13).fontColor('#375749')
          Text('来源：'+item.cardEvidence.source+(item.cardEvidence.cue ? '\n'+item.cardEvidence.cue : ''))
            .fontSize(12).fontColor('#375749')
        }
      }
      if (this.tab === 4 && this.reveal === item.id) { Text(item.detail).fontSize(16).fontColor(this.ink) }
      Row({space:8}) {
        if (this.tab === 1) {
          Button(taskIsActive(item) ? '标为完成' : '恢复待办').fontSize(13).backgroundColor(this.green)
            .enabled(!this.busy).onClick(() => { this.toggle(item); })
        }
        if (this.tab === 4 && this.reveal !== item.id) {
          Button('查看答案').fontSize(13).backgroundColor(this.green).onClick(() => { this.reveal = item.id; })
        } else if (this.tab === 4 && isCardDue(item,this.reviewToday) &&
          (!item.cardEvidence || cardEvidenceCurrent(item.cardEvidence,this.data.notes))) {
          Button('记住了').fontSize(13).backgroundColor(this.green).enabled(!this.busy).onClick(() => { this.grade(item,true); })
          Button('再复习').fontSize(13).backgroundColor('#5D7667').enabled(!this.busy).onClick(() => { this.grade(item,false); })
        }
        if (this.tab === 3 && isLatexFile(item.sourceFile ?? '')) {
          Button(this.openNote===item.id ? '收起 TeX 源码' : '查看 TeX 源码').fontSize(13).backgroundColor(this.green)
            .onClick(() => { this.openNote=this.openNote===item.id ? 0 : item.id; })
        } else if (this.tab === 3 && item.detail.length > 280) {
          Button(this.openNote === item.id ? '收起正文' : '查看全文').fontSize(13).backgroundColor(this.green)
            .onClick(() => { this.openNote = this.openNote === item.id ? 0 : item.id; })
        }
        if (this.tab===2 && isLocalStudyBlock(item)) {
          Button(this.moveBlock?.id===item.id?'取消改期':'改期本段').fontSize(13).backgroundColor('#5D7667')
            .enabled(!this.busy).onClick(()=>{this.startStudyMove(item);})
        } else {
          Button('编辑').fontSize(13).backgroundColor('#5D7667').enabled(!this.busy).onClick(() => { this.editEntry(item); })
        }
      }
      if (this.tab===2 && this.moveBlock?.id===item.id) { this.studyMovePane() }
      if (this.tab===3 && item.detail.trim()) {
        Button('预览导出此笔记').fontSize(12).backgroundColor('#5D7667').enabled(!this.busy)
          .onClick(() => { this.openNoteExport(item.id); })
        Button('按开头摘录制卡').fontSize(12).backgroundColor('#5D7667').enabled(!this.busy)
          .onClick(() => { this.draftEvidenceCard(firstKnowledgeEvidence(item),true); })
      }
      if (this.tab === 4) {
        this.reviewControls(item)
        if (item.cardEvidence) { this.repairControls(item) }
      }
    }.width('100%').alignItems(HorizontalAlign.Start).padding(14).backgroundColor('#FFFFFF').borderRadius(12)
  }

  @Builder repairControls(card: Item) {
    Row({space:6}) {
      Button(this.repairCardId===card.id ? '取消更换' : '更换原文引用').fontSize(12)
        .backgroundColor('#5D7667').enabled(!this.busy).onClick(() => { this.beginEvidenceRepair(card); })
      if ((card.evidenceArchives ?? []).length>0) {
        Button(this.repairHistoryId===card.id ? '收起引用历史' : '看旧引用').fontSize(12).backgroundColor('#5D7667')
          .onClick(() => { this.repairHistoryId=this.repairHistoryId===card.id ? 0 : card.id; })
      }
    }.width('100%')
    if (this.repairCardId===card.id && card.cardEvidence) {
      Text('原引用：'+card.cardEvidence.source+'\n'+card.cardEvidence.excerpt+
        (card.cardEvidence.cue ? '\n'+card.cardEvidence.cue : '')).fontSize(12).fontColor('#375749')
      Text('当前答案：'+card.detail).fontSize(12).fontColor(this.ink)
      if (this.repairSources().length>0) {
        Select(this.repairOptions()).value('选择本机笔记').width('100%').enabled(!this.busy)
          .onSelect((index:number) => {this.previewEvidenceRepair(index);})
      } else { Text('请先通过知识页导入原文。').fontSize(12).fontColor('#375749') }
      if(this.repairEvidence!==null) {
        Text('新引用：'+this.repairEvidence.source+'\n'+this.repairEvidence.excerpt+
          (this.repairEvidence.cue ? '\n'+this.repairEvidence.cue : '')).fontSize(13).fontColor(this.ink)
        Button('确认新原文支持现有答案').fontSize(12).backgroundColor(this.green).enabled(!this.busy)
          .onClick(() => {this.confirmEvidenceRepair();})
      }
    }
    if (this.repairHistoryId===card.id) {
      ForEach(card.evidenceArchives ?? [],(old:EvidenceArchive) => {
        Text('旧引用 · '+dayKey(new Date(old.archivedAt))+' · '+old.source+'\n'+old.excerpt+
          (old.cue ? '\n'+old.cue : '')).fontSize(12).fontColor('#375749')
      },(old:EvidenceArchive,index:number):string=>index.toString()+':'+old.archivedAt.toString())
    }
  }

  @Builder reviewControls(item: Item) {
    Row({space:8}) {
      if (isCardDue(item,this.reviewToday)) {
        Button('跳过今天').fontSize(13).backgroundColor('#5D7667').enabled(!this.busy)
          .onClick(() => { this.changeReviewDate(item.id,reviewRevision(item),shiftDay(this.reviewToday,1)); })
      }
      Button(this.reviewTarget===item.id ? '取消改期' : '调整日期').fontSize(13).backgroundColor(this.green).enabled(!this.busy)
        .onClick(() => { if (this.reviewTarget===item.id) this.reviewTarget=0; else this.chooseReviewDate(item); })
    }.width('100%')
    if (this.reviewTarget===item.id) {
      Text('拟改为 ' + this.reviewDate).fontColor(this.ink)
      Row({space:5}) {
        Button('今天').fontSize(12).onClick(() => { this.reviewDate=this.reviewToday; })
        Button('明天').fontSize(12).onClick(() => { this.reviewDate=shiftDay(this.reviewToday,1); })
        Button('−1 天').fontSize(12).onClick(() => { this.offsetReviewDate(-1); })
        Button('+1 天').fontSize(12).onClick(() => { this.offsetReviewDate(1); })
        Button('+7 天').fontSize(12).onClick(() => { this.offsetReviewDate(7); })
      }
      Button('保存复习日期').fontSize(13).backgroundColor(this.green).enabled(!this.busy)
        .onClick(() => { this.changeReviewDate(item.id,this.reviewExpected,this.reviewDate); })
    }
  }

  @Builder taskWorkflowFields() {
    Text('优先级').fontSize(13).fontColor(this.ink).fontWeight(FontWeight.Bold)
    Row({space:6}) {
      ForEach(TASK_PRIORITY_CHOICES,(choice: string) => {
        Button(taskPriorityLabel(choice)).fontSize(12).layoutWeight(1)
          .backgroundColor(choice === this.taskPriority ? this.green : '#5D7667')
          .enabled(!this.busy).onClick(() => { this.taskPriority = choice; })
      },(choice: string):string => choice)
    }.width('100%')
    Text('状态').fontSize(13).fontColor(this.ink).fontWeight(FontWeight.Bold)
    Flex({wrap:FlexWrap.Wrap}) {
      ForEach(TASK_STATUS_CHOICES,(choice: string) => {
        Button(taskStatusLabel(choice)).fontSize(12).margin({right:4,bottom:4})
          .backgroundColor(choice === this.taskStatusDraft ? this.green : '#5D7667')
          .enabled(!this.busy).onClick(() => { this.taskStatusDraft = choice; })
      },(choice: string):string => choice)
    }.width('100%')
  }

  @Builder prerequisiteEditor() {
    Text('本机前置待办').fontSize(13).fontColor(this.ink).fontWeight(FontWeight.Bold)
    ForEach(this.prereqDraft,(id:number) => {
      Row({space:6}) {
        Text(prerequisiteLabel(this.data.tasks,id)).layoutWeight(1).fontSize(13).fontColor(this.ink)
        Button('移除').fontSize(12).backgroundColor('#5D7667').enabled(!this.busy)
          .onClick(() => { this.prereqDraft=this.prereqDraft.filter((v:number):boolean=>v!==id); })
      }.width('100%')
    },(id:number):string=>id.toString())
    if (this.prereqCandidates().length>0) {
      Select(this.prereqOptions()).value('添加前置待办').width('100%').enabled(!this.busy)
        .onSelect((index:number) => { this.selectPrerequisite(index); })
    }
  }

  @Builder editor() {
    Column({space:9}) {
      TextInput({placeholder: this.tab === 4 ? '问题' : '标题',text:this.title}).maxLength(80)
        .onChange((s: string) => { this.title = s; })
      if (this.tab === 1) {
        TextInput({placeholder:'截止日期 YYYY-MM-DD（可选）',text:this.detail}).maxLength(10)
          .onChange((s: string) => { this.detail = s; })
        TextInput({placeholder:'截止时间 HH:mm（可选）',text:this.deadlineTime}).maxLength(5)
          .onChange((s: string) => { this.deadlineTime = s; })
        TextInput({placeholder:'备注（可选）',text:this.notes}).maxLength(1400).onChange((s:string) => { this.notes = s; })
        this.taskWorkflowFields()
        if (this.edit !== 0) { this.prerequisiteEditor() }
      } else {
        TextArea({placeholder:this.tab === 4 ? '答案' : '正文或备注',text:this.detail}).maxLength(this.tab === 3 ? 40000 : 1400)
          .height(this.tab === 3 ? 95 : 66).onChange((s: string) => { this.detail = s; })
      }
      if (this.tab===4 && this.evidenceDraft) {
        Text('将保留原文引用：'+this.evidenceDraft.source).fontSize(13).fontColor('#375749')
      }
      Row({space:8}) {
        Button(this.edit === 0 ? '添加' : '保存修改').backgroundColor(this.green)
          .enabled(this.ready && !this.busy && this.title.trim().length > 0).onClick(() => { this.saveEntry(); })
        if (this.edit !== 0) { Button('取消编辑').backgroundColor('#5D7667').onClick(() => { this.clearForm(); }) }
      }
    }.width('100%').alignItems(HorizontalAlign.Start).padding(13).backgroundColor('#FFFFFF').borderRadius(12)
  }

  moveDay(delta: number): void {
    this.clearForm();
    this.date = shiftDay(validDay(this.date) ? this.date : dayKey(new Date()),delta);
    this.manualOpen = false;
    this.manualDraft = null;
    this.moveBlock = null;
    this.movePreview = null;
  }

  openNoteExport(id:number): void {
    if (this.busy || this.tab!==3) return;
    try {
      this.noteImport=null;
      this.knowledgeBatch=null;
      this.noteExport=previewNoteShare(this.data,id);
      this.notice='滚动查看知识页上方的单篇导出预览。';
    } catch (error) { this.notice=error instanceof Error?error.message:'无法预览笔记。'; }
  }

  async saveNoteExport(): Promise<void> {
    const preview=this.noteExport;
    if (this.busy || this.tab!==3 || !preview) return;
    this.busy=true;
    try {
      const text=makeNoteShare(this.data,preview,true);
      const name=await saveNoteShareFile(this.getUIContext().getHostContext() as common.UIAbilityContext,text);
      if (name) { this.noteExport=null; this.notice='已保存单篇知识包：'+name+'。未分享给任何人。'; }
    } catch (error) {
      this.noteExport=null;
      this.notice=error instanceof Error?error.message:'未保存知识包。';
    } finally { this.busy=false; }
  }

  async pickNoteShare(): Promise<void> {
    if (this.busy||this.tab!==3) return;
    this.busy=true;
    this.noteExport=null;
    this.noteImport=null;
    this.knowledgeBatch=null;
    try {
      const file=await selectText(this.getUIContext().getHostContext() as common.UIAbilityContext,['.json'],NOTE_SHARE_MAX_BYTES);
      if (!file) return;
      this.noteImport=readNoteShare(file.text);
      this.notice=sameSharedNote(this.data,this.noteImport)?'已存在相同标题和正文。':'请先检查这份资料；确认才保存。';
    } catch (error) { this.notice=error instanceof Error?error.message:'未读取知识包。'; }
    finally { this.busy=false; }
  }

  async saveNoteImport(): Promise<void> {
    const draft=this.noteImport;
    if (this.busy||this.tab!==3||!draft) return;
    try {
      const next=mergeSharedNote(this.data,draft,dayKey(new Date()),true);
      if (await this.save(next,'已保存一篇笔记，原有资料不变。')) this.noteImport=null;
    } catch (error) { this.notice=error instanceof Error?error.message:'未导入知识包。'; }
  }

  @Builder noteSharePane() {
    Button('导入单篇知识包 JSON').fontSize(12).backgroundColor('#5D7667').enabled(!this.busy)
      .onClick(()=>{this.pickNoteShare();})
    if (this.noteExport!==null) {
      Text('单篇导出 · 只含以下标题和正文').fontWeight(FontWeight.Bold).fontColor(this.ink)
      Text('文件未加密。正文若含私人信息或链接也会原样保存，不会自动发送。').fontSize(13).fontColor('#375749')
      Text(this.noteExport.title).fontSize(14).fontColor(this.ink)
      Text(this.noteExport.body).fontSize(13).fontColor(this.ink).copyOption(CopyOptions.LocalDevice)
      Row({space:6}) {
        Button('确认另存为 JSON').backgroundColor(this.green).enabled(!this.busy).onClick(()=>{this.saveNoteExport();})
        Button('取消预览').backgroundColor('#5D7667').enabled(!this.busy).onClick(()=>{this.noteExport=null;})
      }
    }
    if (this.noteImport!==null) {
      Text('单篇导入预览 · 不覆盖旧笔记').fontWeight(FontWeight.Bold).fontColor(this.ink)
      Text(this.noteImport.title).fontSize(14).fontColor(this.ink)
      Text(this.noteImport.body).fontSize(13).fontColor(this.ink)
      if (sameSharedNote(this.data,this.noteImport)) {
        Text('标题和正文已存在，不再保存。').fontSize(13).fontColor('#375749')
      }
      Row({space:6}) {
        Button('确认导入单篇').backgroundColor(this.green)
          .enabled(!this.busy && !sameSharedNote(this.data,this.noteImport)).onClick(()=>{this.saveNoteImport();})
        Button('取消预览').backgroundColor('#5D7667').enabled(!this.busy).onClick(()=>{this.noteImport=null;})
      }
    }
  }

  @Builder knowledgeImport() {
    Text('支持 Markdown、纯文本、字幕、HTML、EML 邮件正文和 LaTeX。不会打开链接或编译源码。').fontSize(13).fontColor('#375749')
    Button(this.knowledgeBatch ? '继续选择文件' : '选择知识文件（最多 8 份）').backgroundColor(this.green)
      .enabled(!this.busy && (!this.knowledgeBatch || this.knowledgeBatch.files.length < KNOWLEDGE_BATCH_LIMIT))
      .onClick(() => { this.pickKnowledgeBatch(); })
    Text('只读取本次选择的文件').fontSize(12).fontColor('#375749')
    if (this.knowledgeBatch !== null) {
      Text('可入库 ' + this.knowledgeBatch.accepted + ' 份 · 相同正文 ' + this.knowledgeBatch.duplicates + ' 份')
        .fontWeight(FontWeight.Bold).fontColor(this.ink)
      ForEach(this.knowledgeBatch.files,(file: KnowledgeFile) => {
        Column({space:5}) {
          Text((file.duplicate ? '重复，跳过 · ' : '待保存 · ') + file.name).fontSize(13).fontWeight(FontWeight.Bold).fontColor(this.ink)
          Text(this.importExcerpt(file)).fontSize(12).fontColor('#375749')
        }.alignItems(HorizontalAlign.Start).width('100%').padding(8).backgroundColor('#FFFFFF').borderRadius(8)
      })
      Row({space:8}) {
        Button('确认保存 ' + this.knowledgeBatch.accepted + ' 份').backgroundColor(this.green)
          .enabled(!this.busy && this.knowledgeBatch.accepted > 0).onClick(() => { this.saveKnowledgeBatch(); })
        Button('取消').backgroundColor('#5D7667').enabled(!this.busy).onClick(() => { this.knowledgeBatch = null; })
      }
    }
  }

  @Builder canvasPane() {
    Text('交大 Canvas · 只读').fontSize(19).fontWeight(FontWeight.Bold).fontColor(this.ink)
    Text('连接 oc.sjtu.edu.cn。Token 仅在本次页面使用，不保存、不显示；可读作业、页面、模块、大纲、课程公告和日历；不提交作业、不更改学校数据。')
      .fontSize(13).fontColor('#375749')
    if (!this.canvasConnected) {
      TextInput({placeholder:'在本机输入 Canvas Token',text:this.canvasToken}).type(InputType.Password).maxLength(4096)
        .enabled(!this.busy).onChange((s:string) => { this.canvasToken = s; })
      Button('连接并读取课程').backgroundColor(this.green).enabled(!this.busy && this.canvasToken.trim().length > 0)
        .onClick(() => { this.connectCanvas(); })
    } else {
      Button('断开连接').backgroundColor('#5D7667').enabled(!this.busy).onClick(() => {
        this.resetCanvas(); this.notice = '已断开。已导入的本机待办不删除。';
      })
      if (this.canvasDraft.length > 0) {
        Text(this.courseName).fontWeight(FontWeight.Bold).fontColor(this.ink)
        ForEach(this.canvasDraft,(a:CanvasPreview) => {
          Text(a.title + (a.dueAt ? ' · ' + a.dueAt : ' · 无截止')).fontSize(13).fontColor(this.ink)
        },(a:CanvasPreview): string => a.sourceKey)
        Button('确认导入 ' + this.canvasDraft.length + ' 项作业').backgroundColor(this.green).enabled(!this.busy)
          .onClick(() => { this.saveCanvas(); })
      }
      if (this.canvasCalendarSummary) {
        Text(this.canvasCalendarSummary).fontSize(13).fontColor(this.ink)
        ForEach(this.canvasCalendar,(r:CalendarComparison) => {
          Text((r.kind==='new' ? '新增' : r.kind==='duplicate' ? '重复' : '冲突保留')+' · '+r.entry.day+' '+
            (r.entry.start===0 && r.entry.duration===1440 ? '全天' : eventTime(r.entry.start,r.entry.duration))+
            ' · '+r.entry.title+(r.entry.location ? ' · '+r.entry.location : '')).fontSize(13).fontColor(this.ink)
        },(r:CalendarComparison):string=>r.entry.uid)
        Row({space:8}) {
          if (this.canvasCalendarNew>0) {
            Button('确认写入课程日历').backgroundColor(this.green).enabled(!this.busy).onClick(() => { this.saveCanvasCalendar(); })
          }
          Button('取消预览').backgroundColor('#5D7667').enabled(!this.busy).onClick(() => { this.clearCanvasCalendar(); })
        }
      }
      if (this.canvasKnowledge !== null) {
        Text(this.canvasKnowledge.title).fontWeight(FontWeight.Bold).fontColor(this.ink)
        Text(this.canvasKnowledge.source).fontSize(12).fontColor('#375749')
        Text(this.canvasKnowledge.text).fontSize(13).fontColor(this.ink)
        Row({space:8}) {
          Button('确认存入本机知识').backgroundColor(this.green).enabled(!this.busy).onClick(() => { this.saveCanvasPage(); })
          Button('取消预览').backgroundColor('#5D7667').enabled(!this.busy).onClick(() => { this.canvasKnowledge = null; })
        }
      }
      if (this.canvasAnnouncements.length > 0) {
        Text('最近 30 天课程公告 · 点击预览').fontSize(14).fontColor(this.ink)
        ForEach(this.canvasAnnouncements,(a:CanvasAnnouncement) => {
          Button(a.title).width('100%').backgroundColor('#5D7667').enabled(!this.busy)
            .onClick(() => { this.previewCanvasAnnouncement(a.id); })
        },(a:CanvasAnnouncement):string => a.source)
      }
      ForEach(this.canvasPages,(page: CanvasPageChoice) => {
        Button(page.title).width('100%').backgroundColor('#5D7667').enabled(!this.busy)
          .onClick(() => { this.previewCanvasPage(page); })
      },(page:CanvasPageChoice):string => page.id.toString())
      if (this.canvasModules.length > 0) {
        Text(this.courseName + ' · 课程模块').fontWeight(FontWeight.Bold).fontColor(this.ink)
        ForEach(this.canvasModules,(m: CanvasModuleChoice) => {
          Button(m.name).width('100%').backgroundColor(this.canvasModuleId === m.id ? this.green : '#5D7667')
            .enabled(!this.busy).onClick(() => { this.listCanvasModulePages(m); })
        },(m: CanvasModuleChoice): string => m.id.toString())
      }
      ForEach(this.canvasModulePages,(page: CanvasModulePageChoice) => {
        Button('模块页面：' + page.title).width('100%').backgroundColor('#5D7667').enabled(!this.busy)
          .onClick(() => { this.previewCanvasModulePage(page); })
      },(page: CanvasModulePageChoice): string => page.itemId.toString())
      Text('选择课程和要读取的内容').fontColor(this.ink)
      ForEach(this.courses,(c:CourseChoice) => {
        Column({space:6}) {
          Text(c.name).fontSize(14).fontColor(this.ink)
          Row({space:8}) {
            Button('读取作业').backgroundColor(this.green).enabled(!this.busy).onClick(() => { this.selectCourse(c); })
            Button('读取已发布页面').backgroundColor('#5D7667').enabled(!this.busy).onClick(() => { this.listCanvasPages(c); })
          }
          Row({space:8}) {
            Button('查看课程模块').backgroundColor('#5D7667').enabled(!this.busy)
              .onClick(() => { this.listCanvasModules(c); })
            Button('读取课程大纲').backgroundColor('#5D7667').enabled(!this.busy)
              .onClick(() => { this.previewCanvasSyllabus(c); })
          }
          Button('查看最近 30 天课程公告').backgroundColor('#5D7667').enabled(!this.busy)
            .onClick(() => { this.listCanvasAnnouncements(c); })
          Button('预览未来 30 天课程日历').backgroundColor('#5D7667').enabled(!this.busy)
            .onClick(() => { this.previewCanvasCalendar(c); })
        }.alignItems(HorizontalAlign.Start).width('100%')
      },(c:CourseChoice):string => c.id.toString())
    }
  }

  @Builder icsImport() {
    Button(this.icsOpen ? '收起 ICS 导入' : '导入桌面日历 ICS').backgroundColor('#5D7667')
      .onClick(() => { this.icsOpen = !this.icsOpen; })
    if (this.icsOpen) {
      Button('选择 .ics 文件').backgroundColor(this.green).enabled(!this.busy).onClick(() => { this.pickFile(); })
      Text('粘贴 ICS 文本，最多 120000 字符。先核对新增、重复和冲突；默认保留旧记录，不处理取消指令。').fontSize(13).fontColor('#375749')
      TextArea({placeholder:'粘贴 ICS', text:this.icsText}).height(90).maxLength(120000)
        .onChange((s:string) => { this.icsText = s; this.icsDraft = []; this.icsCopies = []; })
      Row({space:8}) {
        Button('填入测试日程').backgroundColor('#5D7667').onClick(() => {
          this.icsText = sampleCalendar(validDay(this.date) ? this.date : dayKey(new Date()));
          this.icsDraft = [];
          this.icsCopies = [];
        })
        Button('预览').backgroundColor(this.green).onClick(() => { this.previewICS(); })
      }
      ForEach(this.icsDraft, (row: CalendarComparison) => {
        Column({space:5}) {
          Text((row.kind === 'new' ? '新增' : row.kind === 'duplicate' ? '重复，跳过' : '冲突，保留旧记录') +
            ' · ' + row.entry.title).fontSize(14).fontWeight(FontWeight.Bold).fontColor(this.ink)
          Text('文件：' + row.entry.day + ' ' + eventTime(row.entry.start,row.entry.duration) +
            (row.entry.location ? ' · ' + row.entry.location : '')).fontSize(13).fontColor(this.ink)
          if (row.kind === 'conflict' && row.existing !== null) {
            Text('本机：' + row.existing.title + ' · ' + row.existing.date + ' ' +
              (row.existing.eventStart >= 0 ? eventTime(row.existing.eventStart,row.existing.eventDuration) : '未设时段') +
              (row.existing.eventLocation ? ' · ' + row.existing.eventLocation : '')).fontSize(13).fontColor(this.ink)
            if (row.entry.notes !== row.existing.detail) {
              Text('本机备注：' + (row.existing.detail || '无') + '\n文件备注：' + (row.entry.notes || '无'))
                .fontSize(12).fontColor('#375749')
            }
            if (row.canCopy) {
              Button(this.icsCopies.includes(row.entry.uid) ? '撤销另存选择' : '选择另存独立副本')
                .fontSize(12).backgroundColor('#5D7667').enabled(!this.busy).onClick(() => { this.toggleICSCopy(row.entry.uid); })
            } else {
              Text('重复系列或来源不明确，不自动处理。').fontSize(12).fontColor('#375749')
            }
          }
        }.width('100%').alignItems(HorizontalAlign.Start).padding(8).backgroundColor('#FFFFFF').borderRadius(8)
      }, (row: CalendarComparison): string => row.entry.uid)
      if (this.icsDraft.length > 0) {
        Button('确认新增与所选副本').backgroundColor(this.green).enabled(!this.busy)
          .onClick(() => { this.importICS(); })
      }
    }
  }

  @Builder csvImport() {
    Row({space:8}) {
      Button('导出个人待办 CSV').backgroundColor(this.green).fontSize(13).enabled(this.ready && !this.busy)
        .onClick(() => { this.exportCSV(); })
      Text('不含 Canvas 作业 · 文件未加密').fontSize(12).fontColor('#375749').layoutWeight(1)
    }
    Button(this.csvOpen ? '收起 CSV 导入' : '导入桌面待办 CSV').backgroundColor('#5D7667')
      .onClick(() => { this.csvOpen = !this.csvOpen; })
    if (this.csvOpen) {
      Button('选择 .csv 文件').backgroundColor(this.green).enabled(!this.busy).onClick(() => { this.pickFile(); })
      Text('粘贴桌面版导出的标准 CSV。先预览，再确认导入。').fontColor('#375749').fontSize(13)
      TextArea({placeholder:'粘贴 CSV',text:this.csv}).height(100).maxLength(120000)
        .onChange((s:string) => { this.csv = s; this.csvPreview = []; })
      Row({space:8}) {
        Button('填入测试示例').backgroundColor('#5D7667').onClick(() => {
          this.csv = exampleTaskCSV(); this.csvPreview = [];
        })
        Button('预览').backgroundColor(this.green).onClick(() => { this.previewCSV(); })
      }
      ForEach(this.csvPreview.slice(0,5), (r: PortableTask) => {
        Text(r.title + ' · ' + (r.date || '无截止日')).fontColor(this.ink)
      })
      if (this.csvPreview.length > 0) {
        Button('确认导入 ' + this.csvPreview.length + ' 条').backgroundColor(this.green).enabled(!this.busy)
          .onClick(() => { this.importCSV(); })
      }
    }
  }

  clearEvidence(): void {
    this.query = '';
    this.searched = false;
    this.knowledgeHits = [];
  }

  searchKnowledge(): void {
    this.openNote = 0;
    this.knowledgeHits = findKnowledgeEvidence(this.data.notes,this.query,this.knowledgeTypo);
    this.searched = this.query.trim().length > 0;
  }

  draftEvidenceCard(hit: EvidenceHit, prefill: boolean = false): void {
    if (this.busy) return;
    try {
      const evidence=captureCardEvidence(hit);
      if(!cardEvidenceCurrent(evidence,this.data.notes)) throw Error('原文已变化，请重新选择。');
      this.go(4);
      this.reviewUpcoming=false;
      this.evidenceDraft=evidence;
      if(prefill) this.title='复述「'+hit.note.title.slice(0,60)+'」的原文摘录';
      this.detail=evidenceAnswer(hit);
      this.notice = '已填入摘录和来源。确认后才保存复习卡。';
    } catch (error) { this.notice=error instanceof Error ? error.message : '未选择有效原文。'; }
  }

  @Builder evidenceList() {
    if (this.knowledgeHits.length === 0) {
      Text('没有找到匹配的文本片段。').fontColor('#375749')
    } else {
      Text('找到 ' + this.knowledgeHits.length + ' 条笔记' +
        (this.knowledgeHits.length > MAX_VISIBLE_HITS ? '，显示前 50 条，请缩小范围。' : '')).fontColor('#375749')
    }
    ForEach(this.knowledgeHits.slice(0,MAX_VISIBLE_HITS), (hit: EvidenceHit) => {
      Column({space:8}) {
        Text(hit.note.title).fontWeight(FontWeight.Bold).fontColor(this.ink)
        Text(hit.label + ' · ' + (hit.note.sourceFile || hit.note.sourceWeb || '本机笔记')).fontSize(12).fontColor('#375749')
        if (hit.cue) { Text(hit.cue).fontSize(13).fontColor(this.ink) }
        Text(hit.excerpt).fontSize(14).fontColor(this.ink)
        Row({space:8}) {
          Button(this.openNote === hit.note.id ? '收起正文' : isLatexFile(hit.note.sourceFile ?? '') ? '查看 TeX 源码' : '查看本机全文').fontSize(12).backgroundColor(this.green)
            .onClick(() => { this.openNote = this.openNote === hit.note.id ? 0 : hit.note.id; })
          if (hit.label === '正文匹配') {
            Button('预填复习卡').fontSize(12).backgroundColor('#5D7667').enabled(!this.busy)
              .onClick(() => { this.draftEvidenceCard(hit); })
          }
        }
        if (this.openNote === hit.note.id) {
          Text(hit.note.detail).fontSize(14).fontColor(this.ink).copyOption(CopyOptions.LocalDevice)
        }
      }.width('100%').alignItems(HorizontalAlign.Start).padding(12).backgroundColor('#FFFFFF').borderRadius(12)
    }, (hit: EvidenceHit): string => hit.note.id.toString() + ':' + hit.label + ':' + hit.excerpt + ':' + hit.cue)
  }

  startFixedMove(item:Item): void {
    if (this.busy || this.tab!==2 || !canMoveFixedSeries(item)) return;
    this.fixedMoveId=item.id;
    this.fixedMoveTitle=item.title;
    this.fixedMoveScope='one';
    this.fixedDayDelta=0;
    this.fixedMinuteDelta=0;
    this.fixedMoveDraft=[];
    this.fixedOpen=false;
    this.icsOpen=false;
    this.notice='请检查日历上方的固定课程调整表单。';
  }

  makeFixedMove(): void {
    this.fixedMoveDraft=[];
    try {
      this.fixedMoveDraft=previewFixedCourseMove(this.data,this.fixedMoveId,this.fixedMoveScope,
        this.fixedDayDelta,this.fixedMinuteDelta,Date.now());
      this.notice='预览 '+this.fixedMoveDraft.length+' 次课程，未改动日历。';
    } catch (error) { this.notice=error instanceof Error?error.message:'无法预览调整。'; }
  }

  async saveFixedMove(): Promise<void> {
    if (this.busy || !this.fixedMoveDraft.length) return;
    try {
      const date=this.fixedMoveDraft.find(r=>r.id===this.fixedMoveId)?.day;
      const next=applyFixedCourseMove(this.data,this.fixedMoveId,this.fixedMoveScope,
        this.fixedDayDelta,this.fixedMinuteDelta,Date.now(),this.fixedMoveDraft,true);
      if (await this.save(next,'已调整 '+this.fixedMoveDraft.length+' 次固定课程，其他日程不变。')) {
        if (date) this.date=date;
        this.fixedMoveId=0;
        this.fixedMoveDraft=[];
      }
    } catch (error) {
      this.fixedMoveDraft=[];
      this.notice=error instanceof Error?error.message:'未调整课程。';
    }
  }

  @Builder fixedMovePane() {
    if (this.fixedMoveId>0) {
      Text('调整固定课程：'+this.fixedMoveTitle).fontSize(15).fontWeight(FontWeight.Bold).fontColor(this.ink)
      Row({space:5}) {
        ForEach(['one','following','all'],(v:string)=>{
          Button(v==='one'?'仅本次':v==='following'?'从本次起':'整个系列').fontSize(12).layoutWeight(1)
            .backgroundColor(this.fixedMoveScope===v?this.green:'#5D7667')
            .onClick(()=>{this.fixedMoveScope=v;this.fixedMoveDraft=[];})
        },(v:string):string=>v)
      }.width('100%')
      Row({space:6}) {
        Button('−1 天').fontSize(12).enabled(!this.busy&&this.fixedDayDelta>-31)
          .onClick(()=>{this.fixedDayDelta--;this.fixedMoveDraft=[];})
        Text('日期偏移 '+this.fixedDayDelta+' 天').fontSize(12).layoutWeight(1)
        Button('+1 天').fontSize(12).enabled(!this.busy&&this.fixedDayDelta<31)
          .onClick(()=>{this.fixedDayDelta++;this.fixedMoveDraft=[];})
      }.width('100%')
      Row({space:6}) {
        Button('−15 分钟').fontSize(12).enabled(!this.busy&&this.fixedMinuteDelta>-180)
          .onClick(()=>{this.fixedMinuteDelta-=15;this.fixedMoveDraft=[];})
        Text('时间偏移 '+this.fixedMinuteDelta+' 分钟').fontSize(12).layoutWeight(1)
        Button('+15 分钟').fontSize(12).enabled(!this.busy&&this.fixedMinuteDelta<180)
          .onClick(()=>{this.fixedMinuteDelta+=15;this.fixedMoveDraft=[];})
      }.width('100%')
      Row({space:6}) {
        Button('预览改动').backgroundColor(this.green).enabled(!this.busy&&(this.fixedDayDelta!==0||this.fixedMinuteDelta!==0))
          .onClick(()=>{this.makeFixedMove();})
        Button('取消调整').backgroundColor('#5D7667').enabled(!this.busy)
          .onClick(()=>{this.fixedMoveId=0;this.fixedMoveDraft=[];})
      }
      if (this.fixedMoveDraft.length>0) {
        ForEach(this.fixedMoveDraft,(r:FixedCourseMove)=>{
          Text(r.fromDay+' '+eventTime(r.fromStart,r.duration)+' → '+r.day+' '+eventTime(r.start,r.duration))
            .fontSize(13).fontColor(this.ink)
        },(r:FixedCourseMove):string=>r.id.toString()+':'+r.day+':'+r.start)
        Button('确认调整 '+this.fixedMoveDraft.length+' 次').backgroundColor(this.green).enabled(!this.busy)
          .onClick(()=>{this.saveFixedMove();})
      }
    }
  }

  fixedCourseInput(): FixedCourseInput {
    const input=new FixedCourseInput();
    input.title=this.fixedTitle; input.day=this.fixedDay; input.clock=this.fixedClock;
    input.duration=this.fixedDuration; input.weeks=this.fixedWeeks;
    return input;
  }

  startFixedCourse(): void {
    this.fixedOpen=!this.fixedOpen;
    this.fixedDraft=[];
    if (this.fixedOpen) {
      this.fixedDay=this.date;
      this.fixedTitle='';
      this.fixedClock='08:00';
    }
  }

  makeFixedCourse(): void {
    this.fixedDraft=[];
    try {
      this.fixedDraft=previewFixedCourse(this.data,this.fixedCourseInput(),dayKey(new Date()));
      this.notice='请先检查课程日期、时间和冲突。尚未写入。';
    } catch (error) { this.notice=error instanceof Error ? error.message : '未生成固定课程预览。'; }
  }

  async saveFixedCourse(): Promise<void> {
    if (!this.fixedOpen || this.busy || !this.fixedDraft.length) return;
    try {
      const count=this.fixedDraft.filter(r=>r.kind==='new').length;
      const next=applyFixedCourse(this.data,this.fixedCourseInput(),dayKey(new Date()),this.fixedDraft,true);
      if (await this.save(next,'已写入 '+count+' 次固定课程，原日程未修改。')) {
        this.date=this.fixedDay;
        this.fixedDraft=[];
        this.fixedOpen=false;
      }
    } catch (error) { this.fixedDraft=[]; this.notice=error instanceof Error ? error.message : '未保存固定课程。'; }
  }

  @Builder fixedCoursePane() {
    Button(this.fixedOpen?'收起固定课程':'新建固定课程').backgroundColor('#5D7667').enabled(!this.busy)
      .onClick(() => { this.startFixedCourse(); })
    if (this.fixedOpen) {
      Text('从起始日期按周重复；有冲突时不写入。').fontSize(13).fontColor('#375749')
      TextInput({placeholder:'课程名称',text:this.fixedTitle}).maxLength(80)
        .onChange((v:string)=>{ this.fixedTitle=v; this.fixedDraft=[]; })
      Row({space:6}) {
        TextInput({placeholder:'YYYY-MM-DD',text:this.fixedDay}).maxLength(10).layoutWeight(3)
          .onChange((v:string)=>{ this.fixedDay=v; this.fixedDraft=[]; })
        TextInput({placeholder:'HH:mm',text:this.fixedClock}).maxLength(5).layoutWeight(2)
          .onChange((v:string)=>{ this.fixedClock=v; this.fixedDraft=[]; })
      }.width('100%')
      Text('每次时长（分钟）').fontSize(13).fontColor(this.ink)
      Row({space:6}) {
        ForEach([30,45,60,90,120],(v:number)=>{
          Button(v.toString()).layoutWeight(1).backgroundColor(this.fixedDuration===v?this.green:'#5D7667')
            .onClick(()=>{this.fixedDuration=v;this.fixedDraft=[];})
        },(v:number):string=>v.toString())
      }.width('100%')
      Text('合计周数 · '+this.fixedWeeks).fontSize(13).fontColor(this.ink)
      Row({space:6}) {
        ForEach([1,4,8,16],(v:number)=>{
          Button(v.toString()).layoutWeight(1).backgroundColor(this.fixedWeeks===v?this.green:'#5D7667')
            .onClick(()=>{this.fixedWeeks=v;this.fixedDraft=[];})
        },(v:number):string=>v.toString())
      }.width('100%')
      Row({space:6}) {
        Button('填入测试示例').fontSize(12).backgroundColor('#5D7667').enabled(!this.busy)
          .onClick(()=>{
            this.fixedTitle='QA Weekly Course'; this.fixedDay=shiftDay(dayKey(new Date()),3);
            this.fixedClock='08:00'; this.fixedDuration=60;this.fixedWeeks=4;this.fixedDraft=[];
          })
        Button('预览固定课程').fontSize(12).backgroundColor(this.green).enabled(!this.busy && this.fixedTitle.trim().length>0)
          .onClick(()=>{this.makeFixedCourse();})
      }
      if (this.fixedDraft.length>0) {
        ForEach(this.fixedDraft,(r:FixedCourseCandidate)=>{
          Text(r.slot.day+' '+eventTime(r.slot.startMinute,r.slot.durationMinutes)+' · '+
            (r.kind==='new'?'可写入':r.kind==='duplicate'?'相同课程已存在':'与原日程冲突'))
            .fontSize(13).fontColor(r.kind==='conflict'?'#923E30':this.ink)
        },(r:FixedCourseCandidate):string=>r.slot.day+':'+r.kind)
        Button('确认创建').backgroundColor(this.green).enabled(!this.busy &&
          this.fixedDraft.every(r=>r.kind!=='conflict') && this.fixedDraft.some(r=>r.kind==='new'))
          .onClick(()=>{this.saveFixedCourse();})
      }
    }
  }

  calendarDate(): string {
    return validDay(this.date) ? this.date : dayKey(new Date());
  }

  moveWeek(delta: number): void {
    const target=shiftDay(this.calendarDate(),delta*7);
    if (validDay(target)) this.openAgendaDate(target,1);
  }

  openAgendaDate(day: string, view: number): void {
    if (!validDay(day) || this.busy) return;
    if (this.date!==day) {
      this.clearForm();
      this.fixedOpen=false;
      this.fixedDraft=[];
      this.fixedMoveId=0;
      this.fixedMoveDraft=[];
      this.manualOpen=false;
      this.manualDraft=null;
      this.moveBlock=null;
      this.movePreview=null;
    }
    this.date=day;
    this.calendarView=view;
  }

  @Builder weekPanel() {
    Row({space:6}) {
      Button('上周').fontSize(13).layoutWeight(1).onClick(()=>{this.moveWeek(-1);})
      Button('今天').fontSize(13).layoutWeight(1)
        .onClick(()=>{this.openAgendaDate(dayKey(new Date()),1);})
      Button('下周').fontSize(13).layoutWeight(1).onClick(()=>{this.moveWeek(1);})
    }.width('100%')
    Text('周一至周日 · 点日期查看和编辑当天记录').fontSize(13).fontColor('#375749')
    ForEach(weekAgenda(this.data,this.calendarDate()),(d: AgendaDay)=>{
      Column({space:5}) {
        Button(d.weekday+' '+d.day+(d.day===dayKey(new Date())?' · 今天':''))
          .fontSize(13).width('100%').backgroundColor(d.day===this.date?this.green:'#5D7667')
          .onClick(()=>{this.openAgendaDate(d.day,0);})
        Text('日程 '+d.events.length+' · 截止待办 '+d.tasks.length+' · 实际专注 '+d.focus.length).fontSize(13).fontColor(this.ink)
        ForEach(d.events.slice(0,2),(event: Item)=>{
          Text((event.eventDuration===1440?'全天':event.eventStart>=0?eventTime(event.eventStart,event.eventDuration):'未定时间')
            +' · '+event.title).fontSize(13).fontColor(this.ink).maxLines(2)
        },(event: Item):string=>event.id+':'+event.title+':'+event.eventStart+':'+event.eventDuration)
        ForEach(d.tasks.slice(0,2),(task: Item)=>{
          Text('截止 · '+dueTimeLabel(task.dueMinute)+' · '+task.title).fontSize(13).fontColor(this.ink).maxLines(2)
        },(task: Item):string=>task.id+':'+task.title+':'+task.dueMinute)
        ForEach(d.focus.slice(0,1),(session: CalendarFocus)=>{
          Text('专注 · '+session.range+' · '+session.title).fontSize(13).fontColor(this.ink).maxLines(2)
        },(session: CalendarFocus):string=>session.id+':'+session.title+':'+session.range)
        if (d.events.length>2 || d.tasks.length>2 || d.focus.length>1) {
          Text('更多记录请点日期查看').fontSize(12).fontColor('#375749')
        }
      }.width('100%').alignItems(HorizontalAlign.Start).padding(10)
        .backgroundColor(d.day===this.date?'#E2EFE6':'#FFFFFF').borderRadius(9)
    },(d: AgendaDay):string=>d.day+':'+(d.day===this.date).toString())
  }

  changeMonth(delta: number): void {
    if (this.busy) return;
    const target=offsetCalendarMonth(this.calendarMonth,delta);
    if (target) this.calendarMonth=target;
  }

  @Builder monthPanel() {
    Row({space:6}) {
      Button('上月').fontSize(13).layoutWeight(1).backgroundColor('#5D7667')
        .onClick(()=>{this.changeMonth(-1);})
      Button('今天').fontSize(13).layoutWeight(1).backgroundColor(this.green)
        .onClick(()=>{
          const today=dayKey(new Date());
          this.openAgendaDate(today,2);
          this.calendarMonth=offsetCalendarMonth(today,0);
        })
      Button('下月').fontSize(13).layoutWeight(1).backgroundColor('#5D7667')
        .onClick(()=>{this.changeMonth(1);})
    }.width('100%')
    Text(this.calendarMonth.slice(0,4)+' 年 '+Number(this.calendarMonth.slice(5,7)).toString()+' 月')
      .fontSize(18).fontWeight(FontWeight.Bold).fontColor(this.ink)
    Row({space:3}) {
      ForEach(MONTH_WEEKDAYS,(label: string)=>{
        Text(label).layoutWeight(1).textAlign(TextAlign.Center).fontSize(13).fontColor(this.ink)
      },(label: string):string=>label)
    }.width('100%')
    ForEach(monthAgenda(this.data,this.calendarMonth),(w: MonthWeek)=>{
      Row({space:3}) {
        ForEach(w.cells,(cell: MonthCell)=>{
          if (cell.day) {
            Button(cell.label+(cell.events+cell.tasks+cell.focus>0?'·':'')).fontSize(14).layoutWeight(1).height(38)
              .padding(0).borderRadius(8)
              .backgroundColor(cell.day===this.date?this.green:cell.day===dayKey(new Date())?'#C6E4D2':'#FFFFFF')
              .fontColor(cell.day===this.date?'#FFFFFF':this.ink)
              .onClick(()=>{this.openAgendaDate(cell.day,0);})
          } else {
            Text('').layoutWeight(1).height(38)
          }
        },(cell: MonthCell,i: number): string=>cell.day+':'+i+':'+(cell.day===this.date)+':'+(cell.events+cell.tasks+cell.focus>0))
      }.width('100%')
    },(w: MonthWeek):string=>this.calendarMonth+':'+w.index)
    Text('· 有日程、截止待办或实际专注；点日期查看').fontSize(13).fontColor('#375749')
  }

  @Builder records() {
    if (this.tab === 2) {
      Row({space:8}) {
        Button('日视图').layoutWeight(1).backgroundColor(this.calendarView===0?this.green:'#5D7667')
          .onClick(()=>{this.calendarView=0;})
        Button('周视图').layoutWeight(1).backgroundColor(this.calendarView===1?this.green:'#5D7667')
          .onClick(()=>{this.openAgendaDate(this.calendarDate(),1);})
        Button('月视图').layoutWeight(1).backgroundColor(this.calendarView===2?this.green:'#5D7667')
          .onClick(()=>{
            if (this.calendarView!==2) this.calendarMonth=offsetCalendarMonth(this.calendarDate(),0);
            this.calendarView=2;
          })
      }.width('100%')
    }
    if (this.tab===2 && this.calendarView===1) { this.weekPanel() }
    else if (this.tab===2 && this.calendarView===2) { this.monthPanel() }
    else { this.dayRecords() }
  }

  manualTaskOptions(): SelectOption[] {
    return manualStudyOptions(this.data).map((task: Item): SelectOption=>({value:task.title}));
  }

  manualTaskLabel(): string {
    return manualStudyOptions(this.data).find((task:Item):boolean=>task.id===this.manualTask)?.title ?? '选择待办';
  }

  resetManualDraft(): void {
    this.manualDraft=null;
    this.movePreview=null;
    this.manualMessage='';
  }

  toggleManualStudy(): void {
    this.manualOpen=!this.manualOpen;
    this.moveBlock=null;
    this.resetManualDraft();
    if (this.manualOpen) {
      this.manualDay=this.calendarDate();
      this.manualTask=0;
      this.manualClock='18:00';
      this.manualDuration=30;
    }
  }

  prepareManualStudy(): void {
    this.resetManualDraft();
    try {
      this.manualDraft=manualStudyPreview(this.data,this.manualTask,this.manualDay,this.manualClock,
        this.manualDuration,Date.now());
    } catch (error) {this.manualMessage=error instanceof Error?error.message:'未生成预览。';}
  }

  async saveManualStudy(): Promise<void> {
    if (this.busy||!this.manualOpen||this.manualDraft===null) return;
    const draft=this.manualDraft;
    try {
      const next=commitManualStudy(this.data,draft,this.manualClock,Date.now(),true);
      if (await this.save(next,'已写入执行时间，待办截止未修改。')) {
        this.date=draft.day;
        this.manualOpen=false;
        this.resetManualDraft();
      }
    } catch (error) {
      this.manualDraft=null;
      this.manualMessage=error instanceof Error?error.message:'未写入执行时间。';
    }
  }

  startStudyMove(item: Item): void {
    if (this.busy) return;
    const wasOpen=this.moveBlock?.id===item.id;
    this.manualOpen=false;
    this.resetManualDraft();
    this.moveBlock=wasOpen?null:JSON.parse(JSON.stringify(item)) as Item;
    if (!wasOpen) {
      this.manualDay=item.date;
      this.manualClock=studyBlockClock(item.eventStart);
      this.manualDuration=item.eventDuration;
    }
  }

  makeStudyMove(): void {
    this.resetManualDraft();
    if (this.moveBlock===null||this.busy) return;
    try {
      this.movePreview=previewStudyMove(this.data,this.moveBlock,this.manualDay,this.manualClock,
        this.manualDuration,Date.now());
    } catch(error) {this.manualMessage=error instanceof Error?error.message:'未生成改期预览。';}
  }

  async saveStudyMove(): Promise<void> {
    const original=this.moveBlock,preview=this.movePreview;
    if (this.busy||original===null||preview===null) return;
    try {
      const next=commitStudyMove(this.data,original,preview,Date.now(),true);
      if (await this.save(next,'已调整这一段，待办截止未修改。')) {
        this.date=preview.day;
        this.moveBlock=null;
        this.resetManualDraft();
      }
    } catch(error) {
      this.movePreview=null;
      this.manualMessage=error instanceof Error?error.message:'未保存改期。';
    }
  }

  @Builder manualTimeFields() {
    Row({space:6}) {
      TextInput({placeholder:'YYYY-MM-DD',text:this.manualDay}).maxLength(10).layoutWeight(3)
        .onChange((s:string)=>{this.manualDay=s;this.resetManualDraft();})
      TextInput({placeholder:'HH:mm',text:this.manualClock}).maxLength(5).layoutWeight(2)
        .onChange((s:string)=>{this.manualClock=s;this.resetManualDraft();})
    }.width('100%')
    Row({space:6}) {
      ForEach(['08:00','12:00','18:00','20:00'],(clock:string)=>{
        Button(clock).fontSize(12).padding(3).layoutWeight(1)
          .backgroundColor(clock===this.manualClock?this.green:'#5D7667')
          .onClick(()=>{this.manualClock=clock;this.resetManualDraft();})
      },(clock:string):string=>clock)
    }.width('100%')
    Row({space:6}) {
      Button('−5 分').fontSize(12).backgroundColor('#5D7667').enabled(this.manualDuration>15)
        .onClick(()=>{this.manualDuration-=5;this.resetManualDraft();})
      Text(this.manualDuration+' 分钟').fontSize(13).fontColor(this.ink)
      Button('+5 分').fontSize(12).backgroundColor('#5D7667').enabled(this.manualDuration<480)
        .onClick(()=>{this.manualDuration+=5;this.resetManualDraft();})
    }.width('100%')
  }

  @Builder studyMovePane() {
    Text('只调整此段，不改待办截止').fontSize(13).fontWeight(FontWeight.Bold).fontColor(this.ink)
    this.manualTimeFields()
    Button('预览改期').fontSize(13).backgroundColor(this.green).enabled(!this.busy)
      .onClick(()=>{this.makeStudyMove();})
    if (this.manualMessage) {Text(this.manualMessage).fontSize(13).fontColor('#923E30')}
    if (this.movePreview!==null) {
      Text('原 '+this.movePreview.fromDay+' '+eventTime(this.movePreview.fromStart,this.movePreview.fromDuration))
        .fontSize(13).fontColor(this.ink)
      Text('改为 '+this.movePreview.day+' '+eventTime(this.movePreview.start,this.movePreview.duration))
        .fontSize(13).fontColor(this.ink)
      Button('确认改期').fontSize(13).backgroundColor(this.green).enabled(!this.busy)
        .onClick(()=>{this.saveStudyMove();})
    }
  }

  @Builder manualStudyPane() {
    Button(this.manualOpen?'收起任务执行时间':'+ 安排任务时间').fontSize(13).backgroundColor('#5D7667')
      .enabled(!this.busy).onClick(()=>{this.toggleManualStudy();})
    if (this.manualOpen) {
      Column({space:7}) {
        Text('任务执行时间 · 不改变截止日期').fontSize(14).fontWeight(FontWeight.Bold).fontColor(this.ink)
        if (this.manualTaskOptions().length===0) {
          Text('暂无可安排的待办。').fontSize(13).fontColor('#375749')
        } else {
          Select(this.manualTaskOptions()).value(this.manualTaskLabel()).width('100%')
            .onSelect((i:number)=>{
              this.manualTask=manualStudyOptions(this.data)[i]?.id ?? 0;
              this.resetManualDraft();
            })
          this.manualTimeFields()
          Button('预览执行时间').fontSize(13).backgroundColor(this.green)
            .enabled(!this.busy&&this.manualTask>0).onClick(()=>{this.prepareManualStudy();})
          if (this.manualMessage) {
            Text(this.manualMessage).fontSize(13).fontColor('#923E30')
          }
          if (this.manualDraft!==null) {
            Text(this.manualDraft.title+' · '+this.manualDraft.day+' '+
              eventTime(this.manualDraft.start,this.manualDraft.duration)).fontSize(13).fontColor(this.ink)
            Button('确认写入').fontSize(13).backgroundColor(this.green).enabled(!this.busy)
              .onClick(()=>{this.saveManualStudy();})
          }
        }
      }.width('100%').alignItems(HorizontalAlign.Start).padding(12).backgroundColor('#FFFFFF').borderRadius(9)
    }
  }

  @Builder calendarFocusPane(rows: CalendarFocus[]) {
    if (rows.length>0) {
      Column({space:6}) {
        Text('实际专注 · '+rows.length+' 次').fontWeight(FontWeight.Bold).fontColor(this.ink)
        Text('起止包含暂停，“有效”仅计算专注时间。').fontSize(12).fontColor('#375749')
        ForEach(rows,(session: CalendarFocus)=>{
          Text(session.range+' · '+session.title).fontSize(13).fontColor(this.ink)
          Text(session.summary).fontSize(12).fontColor('#375749')
        },(session: CalendarFocus):string=>session.id+':'+session.title+':'+session.range+':'+session.summary)
      }.width('100%').padding(12).alignItems(HorizontalAlign.Start).backgroundColor('#FFFFFF').borderRadius(9)
    }
  }

  @Builder dayRecords() {
    if (this.tab === 2) {
      Row({space:8}) {
        Button('前一天').backgroundColor(this.green).enabled(!this.busy).onClick(() => { this.moveDay(-1); })
        Text(this.date).layoutWeight(1).textAlign(TextAlign.Center).fontColor(this.ink)
        Button('后一天').backgroundColor(this.green).enabled(!this.busy).onClick(() => { this.moveDay(1); })
      }.width('100%')
      this.manualStudyPane()
      this.calendarFocusPane(calendarFocusForDay(this.data,this.date))
      Row({space:8}) {
        Button('导出本机日历 ICS').fontSize(13).backgroundColor(this.green).enabled(this.ready && !this.busy)
          .onClick(() => { this.exportCalendar(); })
        Text('含地点和备注 · 未加密').fontSize(12).fontColor('#375749').layoutWeight(1)
      }.width('100%')
      TextInput({placeholder:'YYYY-MM-DD',text:this.date}).maxLength(10).onChange((s: string) => { this.date = s; })
      if (this.data.tasks.some((r: Item): boolean => r.date === this.date)) {
        Text('当日截止待办').fontColor(this.ink).fontWeight(FontWeight.Bold)
        ForEach(this.data.tasks.filter((r: Item): boolean => r.date === this.date), (r: Item) => {
          Text(taskStatusLabel(effectiveTaskStatus(r)) + ' · ' + r.title).fontColor(this.ink)
        }, (r: Item): string => r.id.toString() + ':' + effectiveTaskStatus(r) + ':' + r.title)
      }
    }
    if (this.tab === 3) {
      TextInput({placeholder:'搜索正文、标题或文件名',text:this.query}).maxLength(100).enterKeyType(EnterKeyType.Search)
        .onChange((s: string) => { this.query = s; this.searched = false; })
        .onSubmit(() => { this.searchKnowledge(); })
      Row({space:8}) {
        Button('搜索本机知识').backgroundColor(this.green).enabled(this.query.trim().length > 0 && !this.busy)
          .onClick(() => { this.searchKnowledge(); })
        if (this.query) {
          Button('清除搜索').backgroundColor('#5D7667').onClick(() => { this.clearEvidence(); })
        }
      }
      Button(this.knowledgeTypo?'容错搜索：开启':'容错搜索：关闭').fontSize(12).backgroundColor('#5D7667')
        .enabled(!this.busy).onClick(()=>{
          this.knowledgeTypo=!this.knowledgeTypo;
          if (this.searched) this.searchKnowledge();
        })
      if (this.knowledgeTypo) {
        Text('最多允许一处错字。建议单独标记，不能作为制卡原文。').fontSize(12).fontColor('#375749')
      }
    }
    if (this.tab === 4) {
      Text('按设备本地日期复习 · ' + this.reviewToday).fontColor('#375749')
      Row({space:8}) {
        Button('今日到期').layoutWeight(1).backgroundColor(!this.reviewUpcoming ? this.green : '#5D7667')
          .onClick(() => { this.reviewUpcoming=false; this.reviewTarget=0; this.reveal=0; this.repairCardId=0; this.repairHistoryId=0; })
        Button('之后复习').layoutWeight(1).backgroundColor(this.reviewUpcoming ? this.green : '#5D7667')
          .onClick(() => { this.reviewUpcoming=true; this.reviewTarget=0; this.reveal=0; this.repairCardId=0; this.repairHistoryId=0; })
      }.width('100%')
    }
    if (this.tab === 3) { this.knowledgeImport(); this.noteSharePane() }
    this.editor()
    if (this.tab === 1) { this.deadlinePane(300) }
    if (this.tab === 1) { this.csvImport() }
    if (this.tab === 2) { this.fixedMovePane(); this.fixedCoursePane(); this.icsImport() }
    if (this.tab === 3 && this.searched) {
      this.evidenceList()
    } else {
    if (this.shown().length === 0) { Text('暂无记录').fontColor('#375749') }
    ForEach(this.shown(), (item: Item) => {
      this.row(item)
    }, (item: Item): string => item.id.toString() + ':' + item.title + ':' + item.detail + ':' + item.date + ':' + item.done.toString() + ':' + item.status + ':' + item.priority + ':' + item.eventStart + ':' + item.eventDuration + ':' + reviewRevision(item).toString())
    }
  }

  async exportStudyData(): Promise<void> {
    if (!this.ready || this.busy) return;
    this.busy = true;
    try {
      const json = JSON.stringify(makeStudyBackup(this.data),null,2) + '\n';
      const name = await saveBackupFile(this.getUIContext().getHostContext() as common.UIAbilityContext,json);
      if (name) this.notice = '已导出 ' + name + '（未加密）。';
    } catch (error) {
      this.notice = error instanceof Error ? error.message : '备份未完成，请重新导出。';
    } finally { this.busy = false; }
  }

  async previewStudyData(): Promise<void> {
    if (!this.ready || this.busy) return;
    this.backupDraft = null;
    this.backupSummary = '';
    this.busy = true;
    try {
      const picked = await selectText(this.getUIContext().getHostContext() as common.UIAbilityContext,['.json'],BACKUP_BYTES);
      if (!picked) return;
      const draft = readStudyBackup(picked.text);
      const plan = mergeStudyBackup(this.data,draft);
      this.backupSummary = picked.name + ' · 待办 ' + draft.tasks.length + '、日历 ' + draft.events.length +
        '、笔记 ' + draft.notes.length + '、复习卡 ' + draft.cards.length +
        '。将新增 ' + plan.added + '，跳过已存在 ' + plan.skipped + '。' +
        (draft.taskLinks ? ' 前置关系：新增 '+plan.linksAdded+'，保留已有 '+plan.linksKept+'。' : '');
      this.backupDraft = draft;
      this.notice = '请确认后再写入，现有记录不会被覆盖。';
    } catch (error) {
      this.notice = error instanceof Error ? error.message : '无法读取备份，未导入。';
    } finally { this.busy = false; }
  }

  async restoreStudyData(): Promise<void> {
    const draft = this.backupDraft;
    if (!draft || this.busy) return;
    try {
      const plan = mergeStudyBackup(this.data,draft);
      if (plan.added === 0) {
        this.notice = '没有新记录；原有数据未改变。';
        this.backupDraft = null;
        return;
      }
      if (await this.save(plan.data,'已新增 ' + plan.added + ' 条；保留现有记录。' +
        (plan.linksAdded ? ' 恢复 '+plan.linksAdded+' 条前置关系。' : ''))) this.backupDraft = null;
    } catch (error) {
      this.notice = error instanceof Error ? error.message : '恢复失败，未覆盖已有记录。';
    }
  }

  @Builder backupPane() {
    Text('本地学习数据备份').fontWeight(FontWeight.Bold).fontColor(this.ink)
    Text('待办、日历、笔记、复习卡；不含账号凭据、积分和专注历史。导出文件未加密。')
      .fontSize(13).fontColor('#375749')
    Row({space:8}) {
      Button('导出备份').backgroundColor(this.green).enabled(this.ready && !this.busy)
        .onClick(() => { this.exportStudyData(); })
      Button('选择备份').backgroundColor('#5D7667').enabled(this.ready && !this.busy)
        .onClick(() => { this.previewStudyData(); })
    }
    if (this.backupDraft !== null) {
      Text(this.backupSummary).fontColor(this.ink)
      Row({space:8}) {
        Button('确认合并恢复').backgroundColor(this.green).enabled(!this.busy)
          .onClick(() => { this.restoreStudyData(); })
        Button('取消').backgroundColor('#5D7667').enabled(!this.busy)
          .onClick(() => { this.backupDraft = null; this.backupSummary = ''; })
      }
    }
  }

  @Builder deadlinePane(limit: number) {
    Column({space:7}) {
      Text('截止提醒 · 仅应用内').fontWeight(FontWeight.Bold).fontColor(this.ink)
      if (this.dueItems.length === 0) {
        Text('暂无已逾期或即将到期的待办。').fontSize(13).fontColor('#375749')
      }
      ForEach(this.dueItems.slice(0,limit),(r:DueItem) => {
        Text(r.title + ' · ' + r.label).fontSize(13).fontColor(r.priority === 0 ? '#923E30' : '#315B50')
      },(r:DueItem):string => r.id.toString() + ':' + r.title + ':' + r.label)
      if (this.dueItems.length > limit) {
        if (this.tab === 0) {
          Button('查看全部 ' + this.dueItems.length + ' 条').fontSize(13).backgroundColor(this.green)
            .onClick(() => { this.go(1); })
        }
      }
    }.width('100%').alignItems(HorizontalAlign.Start).padding(12).backgroundColor('#FFFFFF').borderRadius(12)
  }

  @Builder home() {
    Column({space:12}) {
      Text('今天的学习').fontSize(24).fontWeight(FontWeight.Bold).fontColor(this.ink)
      Text(dayKey(new Date())).fontColor('#375749')
      Text('已完成待办 ' + this.data.tasks.filter((r: Item): boolean => effectiveTaskStatus(r) === 'completed').length + ' / ' + this.data.tasks.length)
        .fontColor(this.ink).fontSize(18)
      if (this.data.tasks.length > 0) {
        Progress({ value:this.data.tasks.filter((r: Item): boolean => effectiveTaskStatus(r) === 'completed').length,
          total:this.data.tasks.length, type:ProgressType.Linear }).width('100%').color(this.green)
      }
      Text('今天日程 ' + this.data.events.filter((r: Item): boolean => r.date === dayKey(new Date())).length + ' 项')
        .fontColor(this.ink)
      Text('待复习 ' + this.data.cards.filter((r: Item): boolean => isCardDue(r,this.reviewToday)).length +
        ' 张 · 积分 ' + this.data.points).fontColor(this.ink)
      Text('等待前置待办 ' + this.data.tasks.filter((r:Item):boolean=>taskIsActive(r) && !prerequisitesReady(this.data.tasks,r)).length + ' 项')
        .fontSize(13).fontColor('#375749')
      Button('查看待办').backgroundColor(this.green).onClick(() => { this.go(1); })
    }.width('100%').alignItems(HorizontalAlign.Start).padding(18).backgroundColor('#DFEDE3').borderRadius(16)
    this.deadlinePane(3)
    this.backupPane()
  }

  @Builder focus() {
    Text(Math.floor(this.seconds / 60).toString().padStart(2,'0') + ':' +
      (this.seconds % 60).toString().padStart(2,'0')).fontSize(42).fontWeight(FontWeight.Bold).fontColor(this.ink)
    if (this.data.focusEnd === 0) {
      Row({space:8}) {
        ForEach([1,5,25], (m: number) => {
          Button(m.toString() + ' 分钟').layoutWeight(1).backgroundColor(this.selectedMinutes === m ? this.green : '#5D7667')
            .onClick(() => { this.selectedMinutes = m; })
        }, (m: number): string => m.toString())
      }.width('100%')
      Text('本次时长：' + this.selectedMinutes + ' 分钟').fontColor(this.ink).fontSize(14)
      Row({space:6}) {
        ForEach([-10,-1,1,10], (delta:number) => {
          Button((delta > 0 ? '+' : '') + delta.toString()).layoutWeight(1)
            .backgroundColor('#5D7667').enabled(!this.busy &&
              focusMinutesStep(this.selectedMinutes,delta) !== this.selectedMinutes)
            .accessibilityText((delta > 0 ? '增加 ' : '减少 ') + Math.abs(delta).toString() + ' 分钟')
            .onClick(() => { this.selectedMinutes = focusMinutesStep(this.selectedMinutes,delta); })
        },(delta:number):string => delta.toString())
      }.width('100%')
      Select(this.focusChoices()).value(focusTaskTitle(this.data.tasks,this.focusSelection)).width('100%')
        .enabled(!this.busy).onSelect((index: number) => {
          const tasks = this.data.tasks.filter((task: Item): boolean => taskIsActive(task));
          this.focusSelection = index > 0 && index <= tasks.length ? tasks[index-1].id : 0;
        })
      Button('开始专注').backgroundColor(this.green).enabled(!this.busy).onClick(() => { this.startFocus(); })
    } else {
      Text(focusTaskTitle(this.data.tasks,this.data.focusTaskId)).fontColor(this.ink)
      if (this.data.focusPausedAt) {
        Text('已暂停 · 重开应用也会保留剩余时间').fontSize(13).fontColor('#375749')
      }
      Row({space:8}) {
        Button(this.data.focusPausedAt ? '继续专注' : '暂停专注').backgroundColor(this.green)
          .enabled(!this.busy).onClick(() => { this.toggleFocusPause(); })
        Button('提前结束').backgroundColor('#5D7667').enabled(!this.busy).onClick(() => { this.finishFocus(true); })
      }
    }
    Text('仅计时，不限制其他应用，不改变待办状态。').fontSize(13).fontColor('#375749')
    Text('专注历史 · 积分 ' + this.data.points).fontWeight(FontWeight.Bold).fontColor(this.ink)
    ForEach(this.data.sessions, (r: Item) => {
      Column({space:3}) {
        Text(focusHistoryLine(r)).fontColor(this.ink)
        if (r.focusTaskId) {
          Text(focusTaskTitle(this.data.tasks,r.focusTaskId)).fontSize(13).fontColor('#375749')
        }
      }.alignItems(HorizontalAlign.Start)
    }, (r: Item): string => r.id.toString())
  }

  planChoiceRows(draft:LocalPlanDraft): PlannedSlot[] {
    return draft.blocks.filter((b,i)=>draft.blocks.findIndex(v=>v.taskId===b.taskId)===i);
  }

  @Builder planning() {
    Text('离线规划 · 从现有待办安排未来三天').fontWeight(FontWeight.Bold).fontColor(this.ink)
    Text('选择每天有空的时段和每项预计耗时。自动避开现有日程，未定时间的日程按当天占用处理。')
      .fontSize(13).fontColor('#375749')
    Row({space:6}) {
      ForEach([0,1,2],(p:number) => {
        Button(this.planLabels[p]).fontSize(12).layoutWeight(1).backgroundColor(this.planWindow===p ? this.green : '#5D7667')
          .onClick(() => { this.planWindow=p; this.draftPlan=null; })
      },(p:number):string => p.toString())
    }.width('100%')
    Text('每项预计耗时').fontSize(13).fontColor(this.ink)
    Row({space:6}) {
      ForEach([30,45,60,90,120],(m:number) => {
        Button(m.toString()).layoutWeight(1).fontSize(12).backgroundColor(this.planDuration===m ? this.green : '#5D7667')
          .onClick(() => { this.planDuration=m; this.draftPlan=null; })
      },(m:number):string=>m.toString())
    }.width('100%')
    Text('已选 ' + this.planTasks.length + ' 项 · 分钟 / 项').fontSize(13).fontColor(this.ink)
    Button('预览学习时段').backgroundColor(this.green).enabled(!this.busy && this.planTasks.length>0)
      .onClick(() => { this.makePlan(); })
    if ((this.data.planUndo ?? []).length > 0) {
      Button('预览撤回最近学习日程').backgroundColor('#5D7667').enabled(!this.busy)
        .onClick(() => { this.previewPlanUndo(); })
    }
    if (this.planUndoDraft.length > 0) {
      Text('仅撤回以下未开始的时段，待办及其他日程不动。').fontSize(13).fontColor(this.ink)
      ForEach(this.planUndoDraft,(r:Item) => {
        Text(r.date + ' ' + eventTime(r.eventStart,r.eventDuration) + ' · ' + r.title).fontSize(13).fontColor(this.ink)
      },(r:Item):string=>r.id.toString())
      Row({space:8}) {
        Button('确认撤回').backgroundColor('#5D7667').enabled(!this.busy).onClick(() => { this.applyPlanUndo(); })
        Button('不撤回').backgroundColor(this.green).enabled(!this.busy).onClick(() => { this.planUndoDraft=[]; })
      }
    }
    if (this.draftPlan !== null) {
      if (this.draftPlan.blocks.length > 0) {
        Text('按待办选择要写入的时段，同一待办的分段会一起保留。').fontSize(13).fontColor(this.ink)
        ForEach(this.planChoiceRows(this.draftPlan),(b:PlannedSlot) => {
          Button((this.planIncluded.includes(b.taskId) ? '✓ ' : '+ ') + b.title).fontSize(13).width('100%')
            .backgroundColor(this.planIncluded.includes(b.taskId) ? this.green : '#5D7667').enabled(!this.busy)
            .onClick(() => { this.applyPlanChoice(b.taskId); })
        },(b:PlannedSlot):string=>b.taskId.toString())
      }
      ForEach(this.draftPlan.blocks,(b:PlannedSlot) => {
        Text((this.planIncluded.includes(b.taskId) ? '' : '不写入 · ') + b.day + ' ' +
          eventTime(b.startMinute,b.durationMinutes) + ' · ' + b.title).fontSize(13).fontColor(this.ink)
      },(b:PlannedSlot):string=>b.taskId.toString()+b.day+b.startMinute.toString())
      ForEach(this.draftPlan.skipped,(r:PlanRejection) => {
        Text('未安排 · ' + r.title + '：' + r.reason).fontSize(13).fontColor('#923E30')
      },(r:PlanRejection):string=>r.id.toString())
      if (this.draftPlan.blocks.length > 0) {
        Button('确认写入日历 · '+this.planIncluded.length+' 项待办').backgroundColor(this.green)
          .enabled(!this.busy && this.planIncluded.length > 0).onClick(() => { this.applyPlan(); })
      }
    }
    ForEach(this.data.tasks.filter((r:Item):boolean=>taskIsActive(r) && !prerequisitesReady(this.data.tasks,r)),(r:Item) => {
      Text('等待前置 · ' + r.title).fontSize(13).fontColor('#923E30')
    },(r:Item):string=>r.id.toString()+r.title)
    ForEach(eligibleLocalPlan(this.data),(task:Item) => {
      Button((this.planTasks.includes(task.id) ? '✓ ' : '+ ') + task.title + (task.date ? ' · ' + task.date : ''))
        .fontSize(14).width('100%').backgroundColor(this.planTasks.includes(task.id) ? this.green : '#5D7667')
        .enabled(!this.busy).onClick(() => { this.choosePlanTask(task.id); })
    },(task:Item):string=>task.id.toString()+task.title+task.date)
  }

  @Builder rewardForm() {
    if (this.rewardEditor) {
      Text(this.rewardEditing===0 ? '新建奖励' : '编辑奖励').fontColor(this.ink).fontWeight(FontWeight.Bold)
      TextInput({placeholder:'名称',text:this.rewardName}).maxLength(100)
        .onChange((value:string) => { this.rewardName=value; })
      TextInput({placeholder:'说明（可选）',text:this.rewardDescription}).maxLength(500)
        .onChange((value:string) => { this.rewardDescription=value; })
      TextInput({placeholder:'兑换积分',text:this.rewardPrice}).type(InputType.Number).maxLength(7)
        .onChange((value:string) => { this.rewardPrice=value; })
      if (this.rewardEditing===0) {
        Button('填入示例').fontSize(12).backgroundColor('#5D7667').enabled(!this.busy)
          .onClick(() => { this.rewardName='喝杯水'; this.rewardDescription='离开屏幕休息一下'; this.rewardPrice='1'; })
      }
      Row({space:8}) {
        Button('保存奖励').backgroundColor(this.green).enabled(!this.busy && this.rewardName.trim().length>0)
          .onClick(() => { this.storeReward(); })
        Button('取消').backgroundColor('#5D7667').onClick(() => { this.rewardEditor=false; })
      }.width('100%')
    }
  }

  @Builder rewards() {
    Text('积分余额：' + this.data.points).fontColor(this.ink).fontSize(22)
    Text('首次完成待办得 1 分；专注完成按分钟计分。兑换只在本机记账，不涉及消费。')
      .fontColor(this.ink).fontSize(13)
    Button('新建自定义奖励').backgroundColor(this.green).enabled(!this.busy)
      .onClick(() => { this.startRewardEditor(); })
    this.rewardForm()
    if (this.rewardPending !== null) {
      Text('确认兑换「' + this.rewardPending.title + '」，扣除 ' + this.rewardPending.cost + ' 积分？')
        .fontColor(this.ink).fontWeight(FontWeight.Bold)
      Row({space:8}) {
        Button('确认兑换').backgroundColor(this.green).enabled(!this.busy).onClick(() => { this.redeemReward(); })
        Button('取消').backgroundColor('#5D7667').onClick(() => { this.rewardPending=null; })
      }
    }
    ForEach(availableRewards(this.data),(row: RewardOffer) => {
      Column({space:8}) {
        Text(row.title + ' · ' + row.cost + ' 分' + (row.active ? '' : ' · 已停用')).fontColor(this.ink)
        if (row.detail) { Text(row.detail).fontSize(13).fontColor('#375749') }
        Row({space:8}) {
          Button('选择兑换').fontSize(13).backgroundColor(this.green)
            .enabled(!this.busy && row.active && this.data.points>=row.cost).onClick(() => { this.prepareReward(row.id); })
          if (row.id!==0) {
            Button('编辑').fontSize(13).backgroundColor('#5D7667').enabled(!this.busy).onClick(() => { this.startRewardEditor(row); })
            Button(row.active ? '停用' : '启用').fontSize(13).backgroundColor('#5D7667')
              .enabled(!this.busy).onClick(() => { this.toggleReward(row); })
          }
        }
      }.width('100%').alignItems(HorizontalAlign.Start).padding(12).backgroundColor('#FFFFFF').borderRadius(12)
    },(row: RewardOffer):string=>row.id.toString()+':'+row.revision.toString())
    Text('本机兑换历史').fontWeight(FontWeight.Bold).fontColor(this.ink)
    ForEach(this.data.rewards, (row: Item) => {
      Text(row.date + ' · ' + row.title + ' · ' + row.detail).fontColor(this.ink)
    }, (row: Item): string => row.id.toString())
  }

  build() {
    Scroll() {
      Column({space:14}) {
        Text('Study Anchor').fontSize(27).fontWeight(FontWeight.Bold).fontColor(this.ink)
        Text('鸿蒙 · 本机离线工作区').fontSize(13).fontColor('#375749')
        if (this.ready) {
          Row({space:6}) { this.nav(0)
            this.nav(1)
            this.nav(2)
            this.nav(3) }.width('100%')
          Row({space:6}) { this.nav(4)
            this.nav(5)
            this.nav(6)
            this.nav(7) }.width('100%')
          Row({space:6}) { this.nav(8) }.width('100%')
          if (this.tab !== 0) {
            Text(this.labels[this.tab]).fontSize(22).fontWeight(FontWeight.Bold).fontColor(this.ink)
          }
        }
        if (this.notice) { Text(this.notice).fontSize(13).fontColor('#315B50') }
        if (!this.ready) {
          if (!this.busy) { Button('重试读取').backgroundColor(this.green).onClick(() => { this.load(); }) }
        } else if (this.tab === 0) { this.home() }
        else if (this.tab <= 4) { this.records() }
        else if (this.tab === 5) { this.focus() }
        else if (this.tab === 6) { this.planning() }
        else if (this.tab === 7) { this.rewards() }
        else { this.canvasPane() }
      }.width('100%').constraintSize({maxWidth:690}).alignItems(HorizontalAlign.Start).padding(18)
    }.width('100%').height('100%').align(Alignment.Top).backgroundColor('#F1F6EF')
  }
}
