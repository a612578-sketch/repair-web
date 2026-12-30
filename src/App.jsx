import React, { useState, useEffect, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInWithCustomToken,
  signInAnonymously,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  GoogleAuthProvider,
  signInWithPopup
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  setDoc,
  getDoc
} from 'firebase/firestore';
import {
  Plus,
  Search,
  Filter,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Calendar,
  Building2,
  Wrench,
  User,
  LogOut,
  Download,
  Edit3,
  Trash2,
  Send,
  X,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  HardHat,
  Check
} from 'lucide-react';

// ==========================================
// Firebase 初始化設定
// ==========================================
const firebaseConfig = {
  apiKey: "AIzaSyDoUbSfRx7RHO1UP_xn42jXmje-myfjrzA",
  authDomain: "repair-system-2c1bd.firebaseapp.com",
  projectId: "repair-system-2c1bd",
  storageBucket: "repair-system-2c1bd.firebasestorage.app",
  messagingSenderId: "268603652627",
  appId: "1:268603652627:web:e2f10fc59532fb54c89de6",
  measurementId: "G-R2WJ2BT9QK"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'repair-system-2c1bd';

// 棟別、樓層、工種與整體狀態選項清單
const BUILDINGS = ['甲棟', '乙棟', '1F 店面'];
const FLOORS = Array.from({ length: 24 }, (_, i) => `${i + 1}F`);
const WORK_TYPES = ['泥作', '水電', '防水', '油漆', '門窗', '木作', '鐵件', '弱電', '空調', '清潔', '其他'];
const OVERALL_STATUSES = ['待處理', '處理中', '暫緩', '已完成'];

// 1F 店面編號：店1~店16（排除店4與店14）
const SHOP_UNITS = [1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 16].map((n) => `店${n}`);

// 2F~24F 戶別：A戶 ~ T戶
const JIA_UNITS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].map((c) => `${c}戶`);
const YI_UNITS = ['K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T'].map((c) => `${c}戶`);
const RESIDENTIAL_UNITS = [...JIA_UNITS, ...YI_UNITS];

// 依樓層與戶別自動判定棟別
const getBuildingByFloorAndUnit = (floor, unit) => {
  if (floor === '1F' || (unit && unit.startsWith('店'))) return '1F 店面';
  if (unit) {
    const firstChar = unit.charAt(0).toUpperCase();
    if (firstChar >= 'A' && firstChar <= 'J') return '甲棟';
    if (firstChar >= 'K' && firstChar <= 'T') return '乙棟';
  }
  return '甲棟';
};

// 依樓層取得可選戶別清單
const getUnitsByFloor = (floor) => (floor === '1F' ? SHOP_UNITS : RESIDENTIAL_UNITS);

// 取得台灣時間格式化字串 YYYY-MM-DD HH:mm
const formatDateTime = (dateInput = new Date()) => {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// 取得今日日期 YYYY-MM-DD
const getTodayString = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// 計算相對天數 (偏移今日)
const getOffsetDateString = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// 計算預定完成日提醒狀態
const getDueDateAlert = (dueDateStr, overallStatus) => {
  if (overallStatus === '已完成') {
    return { type: 'completed', label: '已完成', color: 'bg-emerald-100 text-emerald-800 border-emerald-200', days: 0 };
  }
  if (!dueDateStr) {
    return { type: 'none', label: '未設定期限', color: 'bg-slate-100 text-slate-600 border-slate-200', days: 999 };
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [y, m, d] = dueDateStr.split('-').map(Number);
  const due = new Date(y, m - 1, d);
  due.setHours(0, 0, 0, 0);

  const diffTime = due.getTime() - today.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return {
      type: 'overdue',
      label: `已逾期 ${Math.abs(diffDays)} 天`,
      color: 'bg-rose-100 text-rose-700 border-rose-300',
      days: diffDays
    };
  }
  if (diffDays === 0) {
    return {
      type: 'today',
      label: '今日到期',
      color: 'bg-amber-100 text-amber-800 border-amber-300',
      days: 0
    };
  }
  if (diffDays <= 3) {
    return {
      type: 'soon',
      label: `剩餘 ${diffDays} 天到期`,
      color: 'bg-orange-100 text-orange-800 border-orange-300',
      days: diffDays
    };
  }
  return {
    type: 'normal',
    label: `剩餘 ${diffDays} 天`,
    color: 'bg-slate-100 text-slate-600 border-slate-200',
    days: diffDays
  };
};

// 示範資料產生器 (符合甲棟/乙棟/1F 店面與接續工種規則)
const createDemoData = (editorName, editorEmail) => [
  {
    building: '甲棟',
    floor: '5F',
    unit: 'A戶',
    workType: '防水',
    nextWorkType1: '泥作',
    nextWorkType2: '油漆',
    description: '主臥浴室乾濕分離矽利康脫落，淋浴時外側磁磚縫有滲漏現象，需重新打除施作防水並測試積水。',
    dueDate: getOffsetDateString(-2), // 已逾期 2 天
    overallStatus: '處理中',
    createdBy: editorName,
    createdByEmail: editorEmail,
    createdAt: formatDateTime(new Date(Date.now() - 86400000 * 4)),
    statusLogs: [
      {
        id: 'log-demo-1',
        text: '現場拍照存證並開立缺失通知單給防水協力廠商',
        editorName: '陳志豪',
        editorEmail: 'chen.zh@buildtech.tw',
        editedAt: formatDateTime(new Date(Date.now() - 86400000 * 3))
      },
      {
        id: 'log-demo-2',
        text: '師傅已於昨日進場剔除舊有矽利康，等待基層乾燥後重新填縫',
        editorName: '王大明',
        editorEmail: 'wang.dm@buildtech.tw',
        editedAt: formatDateTime(new Date(Date.now() - 86400000 * 1))
      }
    ]
  },
  {
    building: '乙棟',
    floor: '12F',
    unit: 'M戶',
    workType: '油漆',
    nextWorkType1: '清潔',
    nextWorkType2: '',
    description: '客廳電視牆上方天花板與樑柱交接處出現明顯色差與細微批土裂紋，需重新批土打磨補漆。',
    dueDate: getOffsetDateString(1), // 剩餘 1 天即將到期
    overallStatus: '待處理',
    createdBy: editorName,
    createdByEmail: editorEmail,
    createdAt: formatDateTime(new Date(Date.now() - 86400000 * 2)),
    statusLogs: [
      {
        id: 'log-demo-3',
        text: '已確認色號為得利乳膠漆 1501 玫瑰白，通知油漆班週四早上進場',
        editorName: '林佳穎',
        editorEmail: 'lin.jy@buildtech.tw',
        editedAt: formatDateTime(new Date(Date.now() - 3600000 * 5))
      }
    ]
  },
  {
    building: '1F 店面',
    floor: '1F',
    unit: '店5',
    workType: '水電',
    nextWorkType1: '泥作',
    nextWorkType2: '清潔',
    description: '店面後方排水溝與地排排水速度緩慢，疑似裝修殘留水泥碎屑阻塞管線，需高壓疏通並確認落水頭密合。',
    dueDate: getOffsetDateString(5), // 正常
    overallStatus: '處理中',
    createdBy: editorName,
    createdByEmail: editorEmail,
    createdAt: formatDateTime(new Date(Date.now() - 86400000 * 1)),
    statusLogs: [
      {
        id: 'log-demo-4',
        text: '水電工班初步以通管條檢查，發現距離地排約 40cm 處有硬塊阻礙',
        editorName: '王大明',
        editorEmail: 'wang.dm@buildtech.tw',
        editedAt: formatDateTime(new Date(Date.now() - 3600000 * 2))
      }
    ]
  },
  {
    building: '甲棟',
    floor: '8F',
    unit: 'G戶',
    workType: '門窗',
    nextWorkType1: '',
    nextWorkType2: '',
    description: '次臥鋁窗氣密條翹起，關閉時手把緊澀且隔音效果下降，需調整五金絞鏈並更換膠條。',
    dueDate: getOffsetDateString(-1), // 已逾期 (但已完成)
    overallStatus: '已完成',
    createdBy: editorName,
    createdByEmail: editorEmail,
    createdAt: formatDateTime(new Date(Date.now() - 86400000 * 6)),
    statusLogs: [
      {
        id: 'log-demo-5',
        text: '門窗廠商已完成膠條更換與五金潤滑調整',
        editorName: '陳志豪',
        editorEmail: 'chen.zh@buildtech.tw',
        editedAt: formatDateTime(new Date(Date.now() - 86400000 * 2))
      },
      {
        id: 'log-demo-6',
        text: '工務複驗合格，啟閉順暢無異音，結案歸檔',
        editorName: '林佳穎',
        editorEmail: 'lin.jy@buildtech.tw',
        editedAt: formatDateTime(new Date(Date.now() - 86400000 * 1))
      }
    ]
  }
];

export default function App() {
  // 認證與使用者狀態
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState(null); // { displayName, email }

  // 登入/註冊彈窗狀態
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // 修繕案件資料
  const [repairs, setRepairs] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [toast, setToast] = useState(null);

  // 篩選與搜尋狀態
  const [filterWorkType, setFilterWorkType] = useState('全部');
  const [filterBuilding, setFilterBuilding] = useState('全部');
  const [filterAlert, setFilterAlert] = useState('全部'); // 全部 | overdue | soon | completed | pending
  const [searchQuery, setSearchQuery] = useState('');

  // 新增/編輯案件 Modal 狀態
  const [showRepairModal, setShowRepairModal] = useState(false);
  const [editingRepair, setEditingRepair] = useState(null);
  const [repairForm, setRepairForm] = useState({
    building: '甲棟',
    floor: '2F',
    unit: 'A戶',
    workType: '泥作',
    nextWorkType1: '',
    nextWorkType2: '',
    description: '',
    dueDate: getTodayString(),
    overallStatus: '待處理',
    initialStatusNote: ''
  });

  // 狀態說明輸入框狀態 (以 repairId 為 key)
  const [newLogInputs, setNewLogInputs] = useState({});
  // 正在編輯的既有狀態說明 { repairId, logId, text }
  const [editingLog, setEditingLog] = useState(null);
  // 展開/收合紀錄 (手機版友善)
  const [expandedCards, setExpandedCards] = useState({});
  // 刪除確認彈窗 (不使用 confirm)
  const [deleteTarget, setDeleteTarget] = useState(null);

  // 顯示 Toast 提示
  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3200);
  };

  // ==========================================
  // 1. Firebase 認證初始化 (RULE 3)
  // ==========================================
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else if (!auth.currentUser) {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error('Auth init error:', err);
        setLoadingData(false);
        setUserProfile({
          displayName: '訪客工務',
          email: 'guest@site.local',
          isGuest: true
        });
        setAuthReady(true);
      }
    };
    initAuth();

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        if (!currentUser.isAnonymous && currentUser.email) {
          setUserProfile({
            displayName: currentUser.displayName || currentUser.email.split('@')[0],
            email: currentUser.email,
            isGuest: false
          });
        } else {
          setUserProfile({
            displayName: currentUser.displayName || '訪客工務',
            email: currentUser.email || 'guest@site.local',
            isGuest: true
          });
        }
      } else {
        setUserProfile({
          displayName: '訪客工務',
          email: 'guest@site.local',
          isGuest: true
        });
        setLoadingData(false);
      }
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, []);

  // ==========================================
  // 2. Firestore 資料監聽 (RULE 1 & RULE 2)
  // ==========================================
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setLoadingData(false);
      return;
    }
    setLoadingData(true);

    const repairsRef = collection(db, 'artifacts', appId, 'public', 'data', 'repairs');
    const unsubscribe = onSnapshot(
      repairsRef,
      (snapshot) => {
        const items = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data()
        }));
        // 在記憶體中依建立時間新到舊排序
        items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setRepairs(items);
        setLoadingData(false);
      },
      (error) => {
        console.error('Firestore read error:', error);
        setLoadingData(false);
        showToast('讀取資料失敗，請檢查連線', 'error');
      }
    );

    return () => unsubscribe();
  }, [user]);

  // 載入示範資料
  const handleLoadDemoData = async () => {
    if (!user) return;
    try {
      const repairsRef = collection(db, 'artifacts', appId, 'public', 'data', 'repairs');
      const editorName = userProfile?.displayName || '系統管理員';
      const editorEmail = userProfile?.email || 'admin@buildtech.tw';
      const demos = createDemoData(editorName, editorEmail);
      for (const item of demos) {
        await addDoc(repairsRef, item);
      }
      showToast('已成功載入 4 筆台灣建案示範修繕資料！');
    } catch (err) {
      console.error('Seed error:', err);
      showToast('載入示範資料失敗', 'error');
    }
  };

  // ==========================================
  // 3. 註冊 / 登入 / 登出處理
  // ==========================================
  const handleGoogleLogin = async () => {
    setAuthError('');
    setAuthLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      setUserProfile({
        displayName: cred.user.displayName || cred.user.email.split('@')[0],
        email: cred.user.email,
        isGuest: false
      });
      setShowAuthModal(false);
      showToast(`Google 登入成功！歡迎工務 ${cred.user.displayName || cred.user.email.split('@')[0]}`);
    } catch (err) {
      console.error('Google login error:', err);
      if (err.code === 'auth/popup-closed-by-user') {
        setAuthError('已取消 Google 登入');
      } else if (err.code === 'auth/popup-blocked') {
        setAuthError('瀏覽器阻擋了 Google 登入彈出視窗，請允許彈出視窗後再試一次');
      } else {
        setAuthError(`Google 登入失敗 (${err.code || 'unknown'})：${err.message || ''}`);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      if (authMode === 'register') {
        if (!authForm.name.trim()) {
          setAuthError('請輸入工務姓名');
          setAuthLoading(false);
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, authForm.email.trim(), authForm.password);
        await updateProfile(cred.user, { displayName: authForm.name.trim() });
        setUserProfile({
          displayName: authForm.name.trim(),
          email: cred.user.email,
          isGuest: false
        });
        showToast(`註冊成功！歡迎工務 ${authForm.name.trim()}`);
      } else {
        const cred = await signInWithEmailAndPassword(auth, authForm.email.trim(), authForm.password);
        setUserProfile({
          displayName: cred.user.displayName || cred.user.email.split('@')[0],
          email: cred.user.email,
          isGuest: false
        });
        showToast(`登入成功！歡迎回來 ${cred.user.displayName || cred.user.email.split('@')[0]}`);
      }
      setShowAuthModal(false);
      setAuthForm({ name: '', email: '', password: '' });
    } catch (err) {
      console.error('Auth error:', err);
      if (err.code === 'auth/email-already-in-use') setAuthError('此電子郵件已被註冊');
      else if (err.code === 'auth/weak-password') setAuthError('密碼強度不足（至少 6 位數）');
      else if (err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found') {
        setAuthError('電子郵件或密碼錯誤');
      } else {
        setAuthError(err.message || '驗證失敗，請重試');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      // 登出後自動重新匿名登入以維持唯讀/訪客瀏覽
      await signInAnonymously(auth);
      showToast('已登出帳號，目前為訪客工務檢視模式');
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  // ==========================================
  // 4. 新增 / 編輯修繕案件
  // ==========================================
  const openCreateModal = () => {
    setEditingRepair(null);
    setRepairForm({
      building: '甲棟',
      floor: '2F',
      unit: 'A戶',
      workType: '泥作',
      nextWorkType1: '',
      nextWorkType2: '',
      description: '',
      dueDate: getTodayString(),
      overallStatus: '待處理',
      initialStatusNote: ''
    });
    setShowRepairModal(true);
  };

  const openEditModal = (item) => {
    const floorVal = item.floor || '2F';
    const availableUnits = getUnitsByFloor(floorVal);
    const unitVal = availableUnits.includes(item.unit) ? item.unit : availableUnits[0];
    setEditingRepair(item);
    setRepairForm({
      building: getBuildingByFloorAndUnit(floorVal, unitVal),
      floor: floorVal,
      unit: unitVal,
      workType: item.workType || '泥作',
      nextWorkType1: item.nextWorkType1 || '',
      nextWorkType2: item.nextWorkType2 || '',
      description: item.description || '',
      dueDate: item.dueDate || getTodayString(),
      overallStatus: item.overallStatus || '待處理',
      initialStatusNote: ''
    });
    setShowRepairModal(true);
  };

  // 表單內：切換樓層時，自動更新可選戶別並連動棟別
  const handleFloorChange = (newFloor) => {
    const units = getUnitsByFloor(newFloor);
    const nextUnit = units.includes(repairForm.unit) ? repairForm.unit : units[0];
    const autoBuilding = getBuildingByFloorAndUnit(newFloor, nextUnit);
    setRepairForm((prev) => ({
      ...prev,
      floor: newFloor,
      unit: nextUnit,
      building: autoBuilding
    }));
  };

  // 表單內：切換戶別時，自動判定棟別
  const handleUnitChange = (newUnit) => {
    const autoBuilding = getBuildingByFloorAndUnit(repairForm.floor, newUnit);
    setRepairForm((prev) => ({
      ...prev,
      unit: newUnit,
      building: autoBuilding
    }));
  };

  const handleSaveRepair = async (e) => {
    e.preventDefault();
    if (!user) {
      showToast('尚未連線至雲端帳號，請先點擊右上角「登入 / 註冊」或重新整理頁面', 'error');
      return;
    }
    if (!repairForm.description.trim()) {
      showToast('請填寫缺失說明', 'error');
      return;
    }

    const editorName = userProfile?.displayName || '訪客工務';
    const editorEmail = userProfile?.email || 'guest@site.local';
    const nowStr = formatDateTime();
    const resolvedBuilding = getBuildingByFloorAndUnit(repairForm.floor, repairForm.unit);

    try {
      if (editingRepair) {
        const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'repairs', editingRepair.id);
        await updateDoc(docRef, {
          building: resolvedBuilding,
          floor: repairForm.floor.trim(),
          unit: repairForm.unit.trim(),
          workType: repairForm.workType,
          nextWorkType1: repairForm.nextWorkType1 || '',
          nextWorkType2: repairForm.nextWorkType2 || '',
          description: repairForm.description.trim(),
          dueDate: repairForm.dueDate,
          overallStatus: repairForm.overallStatus,
          updatedBy: editorName,
          updatedByEmail: editorEmail,
          updatedAt: nowStr
        });
        showToast('修繕案件已更新');
      } else {
        const logs = [];
        if (repairForm.initialStatusNote.trim()) {
          logs.push({
            id: `log-${Date.now()}`,
            text: repairForm.initialStatusNote.trim(),
            editorName,
            editorEmail,
            editedAt: nowStr
          });
        }
        const repairsRef = collection(db, 'artifacts', appId, 'public', 'data', 'repairs');
        await addDoc(repairsRef, {
          building: resolvedBuilding,
          floor: repairForm.floor.trim(),
          unit: repairForm.unit.trim(),
          workType: repairForm.workType,
          nextWorkType1: repairForm.nextWorkType1 || '',
          nextWorkType2: repairForm.nextWorkType2 || '',
          description: repairForm.description.trim(),
          dueDate: repairForm.dueDate,
          overallStatus: repairForm.overallStatus,
          createdBy: editorName,
          createdByEmail: editorEmail,
          createdAt: nowStr,
          statusLogs: logs
        });
        showToast('已新增修繕報修案件');
      }
      setShowRepairModal(false);
    } catch (err) {
      console.error('Save repair error:', err);
      showToast('儲存失敗，請重試', 'error');
    }
  };

  // 快速切換整體狀態
  const handleQuickStatusChange = async (item, newStatus) => {
    if (!user) return;
    const editorName = userProfile?.displayName || '訪客工務';
    const editorEmail = userProfile?.email || 'guest@site.local';
    const nowStr = formatDateTime();
    try {
      const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'repairs', item.id);
      const updatedLogs = [
        ...(item.statusLogs || []),
        {
          id: `log-${Date.now()}`,
          text: `【系統狀態變更】將案件整體狀態更新為「${newStatus}」`,
          editorName,
          editorEmail,
          editedAt: nowStr
        }
      ];
      await updateDoc(docRef, {
        overallStatus: newStatus,
        statusLogs: updatedLogs,
        updatedBy: editorName,
        updatedByEmail: editorEmail,
        updatedAt: nowStr
      });
      showToast(`狀態已更新為「${newStatus}」`);
    } catch (err) {
      console.error('Quick status error:', err);
      showToast('更新狀態失敗', 'error');
    }
  };

  // 刪除案件
  const handleDeleteRepair = async () => {
    if (!deleteTarget || !user) return;
    try {
      const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'repairs', deleteTarget.id);
      await deleteDoc(docRef);
      setDeleteTarget(null);
      showToast('已刪除該筆報修案件');
    } catch (err) {
      console.error('Delete error:', err);
      showToast('刪除失敗', 'error');
    }
  };

  // ==========================================
  // 5. 無限新增與編輯「狀態說明」時間軸
  // ==========================================
  const handleAddStatusLog = async (repair) => {
    const text = (newLogInputs[repair.id] || '').trim();
    if (!text) return;

    const editorName = userProfile?.displayName || '訪客工務';
    const editorEmail = userProfile?.email || 'guest@site.local';
    const nowStr = formatDateTime();

    const newLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      editorName,
      editorEmail,
      editedAt: nowStr
    };

    try {
      const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'repairs', repair.id);
      await updateDoc(docRef, {
        statusLogs: [...(repair.statusLogs || []), newLog],
        updatedBy: editorName,
        updatedByEmail: editorEmail,
        updatedAt: nowStr
      });
      setNewLogInputs((prev) => ({ ...prev, [repair.id]: '' }));
      showToast(`已新增狀態說明（編輯：${editorName}）`);
    } catch (err) {
      console.error('Add log error:', err);
      showToast('新增狀態說明失敗', 'error');
    }
  };

  const handleSaveEditedLog = async (repair) => {
    if (!editingLog || !editingLog.text.trim()) return;

    const editorName = userProfile?.displayName || '訪客工務';
    const editorEmail = userProfile?.email || 'guest@site.local';
    const nowStr = formatDateTime();

    const updatedLogs = (repair.statusLogs || []).map((log) => {
      if (log.id === editingLog.logId) {
        return {
          ...log,
          text: editingLog.text.trim(),
          editorName,
          editorEmail,
          editedAt: nowStr,
          isEdited: true
        };
      }
      return log;
    });

    try {
      const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'repairs', repair.id);
      await updateDoc(docRef, {
        statusLogs: updatedLogs,
        updatedBy: editorName,
        updatedByEmail: editorEmail,
        updatedAt: nowStr
      });
      setEditingLog(null);
      showToast(`已更新狀態說明（編輯：${editorName}）`);
    } catch (err) {
      console.error('Edit log error:', err);
      showToast('更新狀態說明失敗', 'error');
    }
  };

  // ==========================================
  // 6. 統計與篩選邏輯
  // ==========================================
  const stats = useMemo(() => {
    let overdue = 0;
    let soon = 0;
    let completed = 0;
    let pending = 0;

    repairs.forEach((item) => {
      const alert = getDueDateAlert(item.dueDate, item.overallStatus);
      if (item.overallStatus === '已完成') {
        completed++;
      } else {
        pending++;
        if (alert.type === 'overdue') overdue++;
        if (alert.type === 'today' || alert.type === 'soon') soon++;
      }
    });

    return { total: repairs.length, overdue, soon, completed, pending };
  }, [repairs]);

  const filteredRepairs = useMemo(() => {
    return repairs.filter((item) => {
      if (filterWorkType !== '全部') {
        const matchesAnyWorkType =
          item.workType === filterWorkType ||
          item.nextWorkType1 === filterWorkType ||
          item.nextWorkType2 === filterWorkType;
        if (!matchesAnyWorkType) return false;
      }
      if (filterBuilding !== '全部' && item.building !== filterBuilding) return false;

      const alert = getDueDateAlert(item.dueDate, item.overallStatus);
      if (filterAlert === 'overdue' && alert.type !== 'overdue') return false;
      if (filterAlert === 'soon' && alert.type !== 'today' && alert.type !== 'soon') return false;
      if (filterAlert === 'completed' && item.overallStatus !== '已完成') return false;
      if (filterAlert === 'pending' && item.overallStatus === '已完成') return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const inBasic = `${item.building} ${item.floor} ${item.unit} ${item.workType} ${item.nextWorkType1 || ''} ${item.nextWorkType2 || ''} ${item.description}`.toLowerCase().includes(q);
        const inLogs = (item.statusLogs || []).some(
          (log) =>
            log.text.toLowerCase().includes(q) ||
            (log.editorName || '').toLowerCase().includes(q) ||
            (log.editorEmail || '').toLowerCase().includes(q)
        );
        if (!inBasic && !inLogs) return false;
      }
      return true;
    });
  }, [repairs, filterWorkType, filterBuilding, filterAlert, searchQuery]);

  // ==========================================
  // 7. 匯出 CSV (UTF-8 with BOM，Excel 不亂碼)
  // ==========================================
  const handleExportCSV = () => {
    const headers = ['棟別', '樓層', '戶別', '主要工種', '接續工種1', '接續工種2', '缺失說明', '預定完成日', '到期提醒', '整體狀態', '最新狀態說明與編輯紀錄'];
    const escapeCSV = (val) => `"${String(val || '').replace(/"/g, '""')}"`;

    const rows = filteredRepairs.map((item) => {
      const alert = getDueDateAlert(item.dueDate, item.overallStatus);
      const logsStr = (item.statusLogs || [])
        .map((l) => `${l.text} — 編輯：${l.editorName} (${l.editorEmail}) ${l.editedAt}`)
        .join(' | ');
      return [
        item.building,
        item.floor,
        item.unit,
        item.workType,
        item.nextWorkType1 || '無',
        item.nextWorkType2 || '無',
        item.description,
        item.dueDate,
        alert.label,
        item.overallStatus,
        logsStr
      ]
        .map(escapeCSV)
        .join(',');
    });

    const csvContent = '\uFEFF' + [headers.map(escapeCSV).join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `工務修繕報修總表_${getTodayString()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('已匯出 CSV 報表（Excel 可直接開啟）');
  };

  return (
    <div
      className="min-h-screen text-slate-800 font-sans pb-16 relative bg-cover bg-center bg-fixed bg-no-repeat"
      style={{ backgroundImage: "url('/mama.jpg')" }}
    >
      {/* 半透明白色遮罩：數字 85 代表 85% 白霧（覺得太淡可改 75，覺得太深可改 90） */}
      <div className="fixed inset-0 bg-white/85 pointer-events-none z-0" />

      {/* 內容容器：確保所有文字與卡片都在背景遮罩上方 */}
      <div className="relative z-10">
      {/* Toast 提示訊息 */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg text-sm font-medium text-white transition-all ${
            toast.type === 'error' ? 'bg-rose-600' : 'bg-slate-800'
          }`}
        >
          {toast.type === 'error' ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* 頂部導覽列 */}
      <header className="bg-slate-900 text-white sticky top-0 z-30 shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-900 flex items-center justify-center shadow-inner">
              <HardHat className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight">工務修繕報修管理系統</h1>
              <p className="text-xs text-slate-400 hidden sm:block">多工務即時協作・逾期自動提醒・完整編輯軌跡</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {userProfile && (
              <div className="flex items-center gap-2 bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg">
                <User className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="text-left leading-tight">
                  <div className="text-xs sm:text-sm font-semibold text-white flex items-center gap-1.5">
                    {userProfile.displayName}
                    {userProfile.isGuest && (
                      <span className="text-[10px] bg-slate-600 text-slate-200 px-1.5 py-0.5 rounded">訪客</span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 hidden sm:block">{userProfile.email}</div>
                </div>
              </div>
            )}

            {userProfile?.isGuest ? (
              <button
                onClick={() => {
                  setAuthMode('login');
                  setShowAuthModal(true);
                }}
                className="px-3 py-2 text-xs sm:text-sm font-semibold bg-amber-500 hover:bg-amber-400 text-slate-900 rounded-lg transition cursor-pointer"
              >
                登入 / 註冊工務帳號
              </button>
            ) : (
              <button
                onClick={handleLogout}
                className="flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 rounded-lg transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">登出 / 切換</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* 訪客提示橫幅 */}
        {userProfile?.isGuest && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-amber-900">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
              <span>
                目前為<strong>訪客模式</strong>，建議立即註冊或登入工務帳號，以便在狀態說明後方正確標記您的姓名與帳號。
              </span>
            </div>
            <button
              onClick={() => {
                setAuthMode('register');
                setShowAuthModal(true);
              }}
              className="text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg transition cursor-pointer"
            >
              立即註冊工務帳號
            </button>
          </div>
        )}

        {/* 到期提醒統計橫幅 / 快捷篩選卡片 */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <button
            onClick={() => setFilterAlert('全部')}
            className={`text-left p-4 rounded-xl border bg-white shadow-sm transition cursor-pointer ${
              filterAlert === '全部' ? 'ring-2 ring-slate-800 border-slate-800' : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between text-slate-500 text-xs sm:text-sm font-medium">
              <span>全部報修案件</span>
              <Building2 className="w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-2 text-2xl sm:text-3xl font-bold text-slate-800">{stats.total}</div>
          </button>

          <button
            onClick={() => setFilterAlert('overdue')}
            className={`text-left p-4 rounded-xl border bg-white shadow-sm transition cursor-pointer ${
              filterAlert === 'overdue' ? 'ring-2 ring-rose-600 border-rose-600' : 'border-rose-200 hover:border-rose-300'
            }`}
          >
            <div className="flex items-center justify-between text-rose-600 text-xs sm:text-sm font-semibold">
              <span>已逾期案件</span>
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div className="mt-2 text-2xl sm:text-3xl font-bold text-rose-600">{stats.overdue}</div>
            <div className="text-[11px] text-rose-500 mt-0.5">需優先催辦處理</div>
          </button>

          <button
            onClick={() => setFilterAlert('soon')}
            className={`text-left p-4 rounded-xl border bg-white shadow-sm transition cursor-pointer ${
              filterAlert === 'soon' ? 'ring-2 ring-amber-500 border-amber-500' : 'border-amber-200 hover:border-amber-300'
            }`}
          >
            <div className="flex items-center justify-between text-amber-700 text-xs sm:text-sm font-semibold">
              <span>即將到期 (3天內)</span>
              <Clock className="w-4 h-4" />
            </div>
            <div className="mt-2 text-2xl sm:text-3xl font-bold text-amber-600">{stats.soon}</div>
            <div className="text-[11px] text-amber-600 mt-0.5">含今日到期案件</div>
          </button>

          <button
            onClick={() => setFilterAlert('completed')}
            className={`text-left p-4 rounded-xl border bg-white shadow-sm transition cursor-pointer ${
              filterAlert === 'completed' ? 'ring-2 ring-emerald-600 border-emerald-600' : 'border-emerald-200 hover:border-emerald-300'
            }`}
          >
            <div className="flex items-center justify-between text-emerald-700 text-xs sm:text-sm font-semibold">
              <span>已完成結案</span>
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div className="mt-2 text-2xl sm:text-3xl font-bold text-emerald-600">{stats.completed}</div>
          </button>
        </section>

        {/* 工具列：搜尋、篩選、新增與匯出 */}
        <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            {/* 關鍵字搜尋 */}
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜尋戶別、缺失說明、狀態內容或編輯工務..."
                className="w-full pl-9 pr-4 py-2 text-sm bg-slate-50 text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-800 focus:bg-white transition"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleExportCSV}
                className="flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition cursor-pointer"
              >
                <Download className="w-4 h-4" />
                匯出 CSV
              </button>
              <button
                onClick={openCreateModal}
                className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-800 hover:bg-slate-700 rounded-lg shadow-sm transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                新增報修案件
              </button>
            </div>
          </div>

          {/* 棟別與工種篩選標籤 */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-3 border-t border-slate-100">
            <div className="flex items-center gap-2 shrink-0">
              <Filter className="w-4 h-4 text-slate-400" />
              <select
                value={filterBuilding}
                onChange={(e) => setFilterBuilding(e.target.value)}
                className="text-sm bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-800"
              >
                <option value="全部">全部棟別</option>
                {BUILDINGS.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {['全部', ...WORK_TYPES].map((type) => (
                <button
                  key={type}
                  onClick={() => setFilterWorkType(type)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
                    filterWorkType === type
                      ? 'bg-slate-800 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 修繕報修案件列表 */}
        <section className="space-y-4">
          {loadingData ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500">
              <div className="animate-spin w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full mx-auto mb-3"></div>
              <p className="text-sm">正在同步雲端修繕資料...</p>
            </div>
          ) : repairs.length === 0 ? (
            <div className="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center space-y-4">
              <Wrench className="w-12 h-12 text-slate-300 mx-auto" />
              <div>
                <h3 className="text-base font-bold text-slate-700">目前尚無任何報修案件</h3>
                <p className="text-sm text-slate-500 mt-1">您可以直接新增案件，或一鍵載入台灣建案示範資料體驗所有功能。</p>
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  onClick={handleLoadDemoData}
                  className="px-4 py-2 text-sm font-semibold bg-amber-500 hover:bg-amber-400 text-slate-900 rounded-lg transition cursor-pointer"
                >
                  載入示範修繕資料 (4筆)
                </button>
                <button
                  onClick={openCreateModal}
                  className="px-4 py-2 text-sm font-semibold bg-slate-800 hover:bg-slate-700 text-white rounded-lg transition cursor-pointer"
                >
                  + 新增第一筆案件
                </button>
              </div>
            </div>
          ) : filteredRepairs.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500">
              <p className="text-sm">找不到符合篩選條件的報修案件，請嘗試清除搜尋或切換篩選標籤。</p>
            </div>
          ) : (
            filteredRepairs.map((item) => {
              const alert = getDueDateAlert(item.dueDate, item.overallStatus);
              const logs = item.statusLogs || [];
              const isExpanded = expandedCards[item.id] !== false; // 預設展開方便工務檢視

              return (
                <article
                  key={item.id}
                  className={`bg-white rounded-xl border shadow-sm overflow-hidden transition ${
                    alert.type === 'overdue'
                      ? 'border-rose-300 ring-1 ring-rose-100'
                      : 'border-slate-200'
                  }`}
                >
                  {/* 卡片標頭：位置、工種流程、到期提醒與操作 */}
                  <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 text-white text-xs sm:text-sm font-bold">
                        {item.building}・{item.floor}・{item.unit}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold">
                        <Wrench className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {[item.workType, item.nextWorkType1, item.nextWorkType2]
                            .filter(Boolean)
                            .join(' → ')}
                        </span>
                      </span>
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-semibold ${alert.color}`}>
                        <Calendar className="w-3.5 h-3.5" />
                        預定：{item.dueDate} ({alert.label})
                      </span>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center">
                      <select
                        value={item.overallStatus}
                        onChange={(e) => handleQuickStatusChange(item, e.target.value)}
                        className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border cursor-pointer focus:outline-none ${
                          item.overallStatus === '已完成'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : item.overallStatus === '處理中'
                            ? 'bg-sky-50 text-sky-700 border-sky-200'
                            : item.overallStatus === '暫緩'
                            ? 'bg-slate-100 text-slate-600 border-slate-300'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {OVERALL_STATUSES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>

                      <button
                        onClick={() => openEditModal(item)}
                        title="編輯案件資訊"
                        className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setDeleteTarget(item)}
                        title="刪除案件"
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* 缺失說明 */}
                  <div className="p-4 sm:p-5 bg-slate-50/50">
                    <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">缺失說明</div>
                    <p className="text-sm sm:text-base text-slate-800 leading-relaxed">{item.description}</p>
                    <div className="mt-2 text-[11px] text-slate-400">
                      建檔：{item.createdBy || '工務'} ({item.createdByEmail || '-'})・{item.createdAt}
                    </div>
                  </div>

                  {/* 狀態說明時間軸 (可無限新增，自動標記編輯工務名稱/帳號/時間) */}
                  <div className="p-4 sm:p-5 border-t border-slate-100">
                    <div className="flex items-center justify-between mb-3">
                      <button
                        onClick={() => setExpandedCards((prev) => ({ ...prev, [item.id]: !isExpanded }))}
                        className="flex items-center gap-1.5 text-sm font-bold text-slate-700 hover:text-slate-900 cursor-pointer"
                      >
                        <MessageSquare className="w-4 h-4 text-slate-500" />
                        <span>狀態說明紀錄（共 {logs.length} 筆，可無限新增）</span>
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="space-y-3">
                        {/* 既有狀態說明列表 */}
                        {logs.length === 0 ? (
                          <p className="text-xs text-slate-400 italic py-2">尚無狀態說明紀錄，請在下方新增第一筆處理進度。</p>
                        ) : (
                          <div className="space-y-2 pl-3 border-l-2 border-slate-200">
                            {logs.map((log) => {
                              const isThisEditing = editingLog?.repairId === item.id && editingLog?.logId === log.id;
                              return (
                                <div key={log.id} className="bg-slate-50 rounded-lg p-3 border border-slate-200/80 text-sm">
                                  {isThisEditing ? (
                                    <div className="flex flex-col sm:flex-row gap-2">
                                      <input
                                        type="text"
                                        value={editingLog.text}
                                        onChange={(e) => setEditingLog({ ...editingLog, text: e.target.value })}
                                        className="flex-1 px-3 py-1.5 text-sm bg-white text-slate-900 placeholder:text-slate-400 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-800"
                                        autoFocus
                                      />
                                      <div className="flex items-center gap-1.5">
                                        <button
                                          onClick={() => handleSaveEditedLog(item)}
                                          className="flex items-center gap-1 px-3 py-1.5 bg-slate-800 text-white text-xs font-semibold rounded-lg hover:bg-slate-700 cursor-pointer"
                                        >
                                          <Check className="w-3.5 h-3.5" /> 儲存
                                        </button>
                                        <button
                                          onClick={() => setEditingLog(null)}
                                          className="px-2.5 py-1.5 bg-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-300 cursor-pointer"
                                        >
                                          取消
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                                      <div className="text-slate-800 leading-relaxed break-words flex-1">
                                        <span>{log.text}</span>
                                        <span className="ml-2 inline-flex flex-wrap items-center gap-1 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded">
                                          — 編輯：{log.editorName} ({log.editorEmail}) {log.editedAt}
                                          {log.isEdited && <span className="text-[10px] text-indigo-500">(已修改)</span>}
                                        </span>
                                      </div>
                                      <button
                                        onClick={() =>
                                          setEditingLog({ repairId: item.id, logId: log.id, text: log.text })
                                        }
                                        className="text-xs text-slate-400 hover:text-slate-700 flex items-center gap-0.5 shrink-0 cursor-pointer"
                                      >
                                        <Edit3 className="w-3 h-3" /> 編輯
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* 新增狀態說明輸入框 */}
                        <div className="flex flex-col sm:flex-row gap-2 pt-2">
                          <input
                            type="text"
                            value={newLogInputs[item.id] || ''}
                            onChange={(e) => setNewLogInputs((prev) => ({ ...prev, [item.id]: e.target.value }))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddStatusLog(item);
                              }
                            }}
                            placeholder={`輸入新的狀態說明（送出後將自動標記：${userProfile?.displayName || '訪客工務'}）...`}
                            className="flex-1 px-3.5 py-2 text-sm bg-white text-slate-900 placeholder:text-slate-400 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-800"
                          />
                          <button
                            onClick={() => handleAddStatusLog(item)}
                            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-sm font-semibold rounded-lg transition shrink-0 cursor-pointer"
                          >
                            <Send className="w-4 h-4" />
                            <span>+ 新增狀態說明</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </section>
      </main>

      {/* ==========================================
          彈窗 1：註冊 / 登入工務帳號
      ========================================== */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">{authMode === 'login' ? '工務帳號登入' : '註冊新工務帳號'}</h2>
              <button onClick={() => setShowAuthModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAuthSubmit} className="p-6 space-y-4">
              {authError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg">
                  {authError}
                </div>
              )}

              {/* Google 一鍵登入按鈕 */}
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={authLoading}
                className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 text-slate-700 font-semibold rounded-lg text-sm border border-slate-300 shadow-xs flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                </svg>
                <span>使用 Google 帳號 (Gmail) 快速登入</span>
              </button>

              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-slate-200"></div>
                <span className="flex-shrink mx-3 text-slate-400 text-xs">或使用電子郵件密碼</span>
                <div className="flex-grow border-t border-slate-200"></div>
              </div>

              {authMode === 'register' && (
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">工務姓名 *</label>
                  <input
                    type="text"
                    required
                    value={authForm.name}
                    onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                    placeholder="例如：王大明"
                    className="w-full px-3.5 py-2 bg-white text-slate-900 placeholder:text-slate-400 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-800"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">電子郵件 Email *</label>
                <input
                  type="email"
                  required
                  value={authForm.email}
                  onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                  placeholder="wang@example.com"
                  className="w-full px-3.5 py-2 bg-white text-slate-900 placeholder:text-slate-400 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-800"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">密碼 *</label>
                <input
                  type="password"
                  required
                  value={authForm.password}
                  onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                  placeholder="至少 6 位數"
                  className="w-full px-3.5 py-2 bg-white text-slate-900 placeholder:text-slate-400 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-800"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">密碼 *</label>
                <input
                  type="password"
                  required
                  value={authForm.password}
                  onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                  placeholder="至少 6 位數"
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-800"
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-lg text-sm transition cursor-pointer disabled:opacity-60"
              >
                {authLoading ? '處理中...' : authMode === 'login' ? '登入系統' : '立即註冊並登入'}
              </button>

              <div className="text-center text-xs text-slate-500 pt-2">
                {authMode === 'login' ? (
                  <>
                    還沒有工務帳號？{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('register');
                        setAuthError('');
                      }}
                      className="text-slate-800 font-bold underline cursor-pointer"
                    >
                      立即註冊
                    </button>
                  </>
                ) : (
                  <>
                    已經有帳號了？{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('login');
                        setAuthError('');
                      }}
                      className="text-slate-800 font-bold underline cursor-pointer"
                    >
                      返回登入
                    </button>
                  </>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==========================================
          彈窗 2：新增 / 編輯修繕報修案件
      ========================================== */}
      {showRepairModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between sticky top-0">
              <h2 className="text-lg font-bold">{editingRepair ? '編輯修繕案件' : '新增修繕報修案件'}</h2>
              <button onClick={() => setShowRepairModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveRepair} className="p-6 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">樓層 *</label>
                  <select
                    value={repairForm.floor}
                    onChange={(e) => handleFloorChange(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-slate-800"
                  >
                    {FLOORS.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {repairForm.floor === '1F' ? '店面編號 *' : '戶別 *'}
                  </label>
                  <select
                    value={repairForm.unit}
                    onChange={(e) => handleUnitChange(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-slate-800"
                  >
                    {getUnitsByFloor(repairForm.floor).map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    棟別 <span className="text-[10px] font-medium text-indigo-600">(自動連動)</span>
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={repairForm.building}
                    className="w-full px-3 py-2 border border-indigo-200 bg-indigo-50/70 text-indigo-900 font-bold rounded-lg text-sm cursor-not-allowed focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">主要工種 *</label>
                  <select
                    value={repairForm.workType}
                    onChange={(e) => setRepairForm({ ...repairForm, workType: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-slate-800"
                  >
                    {WORK_TYPES.map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">接續工種 1（選填）</label>
                  <select
                    value={repairForm.nextWorkType1}
                    onChange={(e) => setRepairForm({ ...repairForm, nextWorkType1: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-slate-800"
                  >
                    <option value="">無</option>
                    {WORK_TYPES.map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">接續工種 2（選填）</label>
                  <select
                    value={repairForm.nextWorkType2}
                    onChange={(e) => setRepairForm({ ...repairForm, nextWorkType2: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-slate-800"
                  >
                    <option value="">無</option>
                    {WORK_TYPES.map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">預定完成日 *</label>
                  <input
                    type="date"
                    required
                    value={repairForm.dueDate}
                    onChange={(e) => setRepairForm({ ...repairForm, dueDate: e.target.value })}
                    className="w-full px-3 py-2 bg-white text-slate-900 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-800 [color-scheme:light]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">整體狀態</label>
                  <select
                    value={repairForm.overallStatus}
                    onChange={(e) => setRepairForm({ ...repairForm, overallStatus: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white text-slate-900 focus:ring-2 focus:ring-slate-800"
                  >
                    {OVERALL_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">缺失說明 *</label>
                <textarea
                  required
                  rows={3}
                  value={repairForm.description}
                  onChange={(e) => setRepairForm({ ...repairForm, description: e.target.value })}
                  placeholder="請詳細描述缺失位置與現象..."
                  className="w-full px-3 py-2 bg-white text-slate-900 placeholder:text-slate-400 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-800"
                />
              </div>

              {!editingRepair && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">初始狀態說明（選填）</label>
                  <input
                    type="text"
                    value={repairForm.initialStatusNote}
                    onChange={(e) => setRepairForm({ ...repairForm, initialStatusNote: e.target.value })}
                    placeholder="例如：已通知泥作師傅週三進場評估"
                    className="w-full px-3 py-2 bg-white text-slate-900 placeholder:text-slate-400 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-800"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowRepairModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-semibold text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition cursor-pointer"
                >
                  {editingRepair ? '儲存修改' : '確認新增案件'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==========================================
          彈窗 3：刪除確認視窗
      ========================================== */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-800">確認刪除報修案件？</h3>
            <p className="text-sm text-slate-600">
              即將刪除 <strong>{deleteTarget.building}・{deleteTarget.floor}・{deleteTarget.unit} ({deleteTarget.workType})</strong>，刪除後將無法復原。
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                取消
              </button>
              <button
                onClick={handleDeleteRepair}
                className="px-4 py-2 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
              >
                確認刪除
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
