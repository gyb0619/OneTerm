import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  GraduationCap,
  Lock,
  User,
  AlertTriangle,
  CheckCircle2,
  LogOut,
  ArrowRight,
  ShieldAlert,
  ShieldCheck,
  Loader2,
  Eye,
  EyeOff,
  UserPlus,
} from 'lucide-react';
import { ApiClientError, httpClient } from '../../shared/api/httpClient';
import { useAppStore } from '../../shared/store/useAppStore';
import { useToastStore } from '../../shared/store/useToastStore';
import { CustomSelect } from '../../shared/components/CustomSelect';
import type { AvailableModelDto, UserProfileResponse } from '../../shared/types/api';

type AuthMode = 'login' | 'register';

export const AuthPage: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser, setCurrentUser } = useAppStore();
  const pushToast = useToastStore((s) => s.pushToast);

  const [mode, setMode] = useState<AuthMode>('login');
  const [username, setUsername] = useState('示例信息');
  const [password, setPassword] = useState('Demo@123456');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  const [loadingLogin, setLoadingLogin] = useState(false);
  const [loadingRegister, setLoadingRegister] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [models, setModels] = useState<AvailableModelDto[]>([]);
  const [switchingModel, setSwitchingModel] = useState(false);

  const switchMode = (nextMode: AuthMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setErrorMsg(null);
    setErrorCode(null);
    setSuccessMsg(null);
  };

  useEffect(() => {
    let mounted = true;
    httpClient
      .get<UserProfileResponse>('/api/auth/me')
      .then((profile) => {
        if (mounted) {
          setCurrentUser(profile);
        }
      })
      .catch(() => {
        // 未登录时静默处理
      });
    return () => {
      mounted = false;
    };
  }, [setCurrentUser]);

  useEffect(() => {
    if (!currentUser) {
      setModels([]);
      return;
    }
    httpClient
      .get<AvailableModelDto[]>('/api/auth/models')
      .then((list) => setModels(list))
      .catch(() => setModels([]));
  }, [currentUser]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setErrorCode(null);
    setSuccessMsg(null);

    if (!username.trim() || !password) {
      setErrorMsg('请输入用户名和密码');
      return;
    }

    setLoadingLogin(true);
    try {
      const profile = await httpClient.post<UserProfileResponse>('/api/auth/login', {
        username: username.trim(),
        password,
      });
      setCurrentUser(profile);
      setSuccessMsg(`欢迎回来，${profile.username}！正在进入学期工作台...`);
      navigate('/calendar');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorCode(err.code);
        setErrorMsg(err.message);
      } else {
        setErrorMsg('登录请求异常，请检查网络连接');
      }
    } finally {
      setLoadingLogin(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setErrorCode(null);
    setSuccessMsg(null);

    const trimmedName = regUsername.trim();
    if (!/^[\p{L}\p{N}_.-]{2,32}$/u.test(trimmedName)) {
      setErrorMsg('用户名需为 2 至 32 位，仅支持中英文、数字及下划线、短横线、点号');
      return;
    }
    if (trimmedName.toLowerCase() === 'admin') {
      setErrorMsg('该用户名为系统保留名称，请更换其他用户名');
      return;
    }
    if (regPassword.length < 8 || regPassword.length > 64) {
      setErrorMsg('密码长度需在 8 至 64 位之间');
      return;
    }
    if (!/[A-Za-z]/.test(regPassword) || !/[0-9]/.test(regPassword)) {
      setErrorMsg('密码需同时包含至少 1 个英文字母和 1 个数字');
      return;
    }

    setLoadingRegister(true);
    try {
      const profile = await httpClient.post<UserProfileResponse>('/api/auth/register', {
        username: trimmedName,
        password: regPassword,
      });
      setCurrentUser(profile);
      setSuccessMsg(`注册成功，欢迎你，${profile.username}！正在进入独立日程空间...`);
      pushToast({ variant: 'success', message: '注册成功，已自动登录' });
      navigate('/calendar');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorCode(err.code);
        setErrorMsg(err.message);
      } else {
        setErrorMsg('注册请求异常，请检查网络连接');
      }
    } finally {
      setLoadingRegister(false);
    }
  };


  const handleLogout = async () => {
    try {
      await httpClient.post('/api/auth/logout');
    } catch {
      // ignore
    }
    setCurrentUser(null);
    setSuccessMsg(null);
    pushToast({ variant: 'info', message: '已安全退出登录' });
  };

  const handleSelectModel = async (modelId: number) => {
    setSwitchingModel(true);
    try {
      await httpClient.put('/api/auth/preferred-model', { modelId });
      const profile = await httpClient.get<UserProfileResponse>('/api/auth/me');
      setCurrentUser(profile);
      pushToast({ variant: 'success', message: '偏好对话模型已更新' });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('切换模型失败');
      }
    } finally {
      setSwitchingModel(false);
    }
  };

  const isLockedError = errorCode === 'ACCOUNT_LOCKED';

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-8 bg-slate-50/70">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 sm:p-8 space-y-6 animate-scale-in">
        {/* 品牌标识 */}
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-teal-600 text-white flex items-center justify-center mx-auto shadow-sm shadow-teal-600/20 hover:scale-105 hover:rotate-3 transition-transform duration-200">
            <GraduationCap className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">一学期 OneTerm</h1>
          <p className="text-xs text-slate-500">一学期，一张图</p>
        </div>

        {/* 登录 / 注册分段切换 */}
        <div
          role="tablist"
          aria-label="账号操作切换"
          className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 border border-slate-200/70"
        >
          <button
            type="button"
            role="tab"
            id="tab-login"
            aria-selected={mode === 'login'}
            aria-controls="panel-login"
            onClick={() => switchMode('login')}
            className={`py-2 px-3 rounded-lg text-xs font-medium transition-all duration-200 ${
              mode === 'login'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            账号登录
          </button>
          <button
            type="button"
            role="tab"
            id="tab-register"
            aria-selected={mode === 'register'}
            aria-controls="panel-register"
            onClick={() => switchMode('register')}
            className={`py-2 px-3 rounded-lg text-xs font-medium transition-all duration-200 flex items-center justify-center gap-1.5 ${
              mode === 'register'
                ? 'bg-white text-teal-700 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            注册新账号
          </button>
        </div>

        {/* 错误提示 */}
        {errorMsg && (
          <div
            role="alert"
            className={`p-3 rounded-lg border text-xs flex items-start gap-2 animate-fade-slide-down ${
              isLockedError
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            {isLockedError ? (
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-semibold">{isLockedError ? '账号已锁定' : '提示'}</div>
              <div>{errorMsg}</div>
            </div>
          </div>
        )}

        {/* 成功提示 */}
        {successMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2 animate-fade-slide-down">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {mode === 'login' ? (
          /* 登录表单 */
          <form
            key="login-form"
            id="panel-login"
            role="tabpanel"
            aria-labelledby="tab-login"
            onSubmit={handleLogin}
            className="space-y-3.5"
          >
            <div>
              <label
                htmlFor="login-username"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                用户名
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-username"
                  name="username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="示例信息 或 已注册账号"
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  {...({ autocorrect: 'off' } as Record<string, string>)}
                  enterKeyHint="next"
                  className="auth-field-input w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                密码
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  name="password"
                  type={showLoginPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="请输入密码"
                  autoComplete="current-password"
                  enterKeyHint="done"
                  className="auth-field-input w-full pl-9 pr-9 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword((prev) => !prev)}
                  aria-label={showLoginPassword ? '隐藏密码' : '显示密码'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded"
                >
                  {showLoginPassword ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loadingLogin}
              className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs shadow-sm flex items-center justify-center gap-1.5 transition disabled:opacity-60"
            >
              {loadingLogin ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              {loadingLogin ? '验证中...' : '登录'}
            </button>
          </form>
        ) : (
          /* 自助注册表单 */
          <form
            key="register-form"
            id="panel-register"
            role="tabpanel"
            aria-labelledby="tab-register"
            onSubmit={handleRegister}
            className="space-y-3.5"
          >
            <div>
              <label
                htmlFor="register-username"
                className="block text-xs font-medium text-slate-700 mb-0.5"
              >
                新用户名
              </label>
              <span id="register-username-hint" className="block text-[11px] text-slate-500 mb-1.5">
                2 至 32 位中英文、数字或 _ - .（不可使用保留名 admin）
              </span>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="register-username"
                  name="new-username"
                  type="text"
                  required
                  minLength={2}
                  maxLength={32}
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value)}
                  placeholder="例如：ai_2502_lin"
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  {...({ autocorrect: 'off' } as Record<string, string>)}
                  enterKeyHint="next"
                  aria-describedby="register-username-hint"
                  className="auth-field-input w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="register-password"
                className="block text-xs font-medium text-slate-700 mb-0.5"
              >
                设置密码
              </label>
              <span id="register-password-hint" className="block text-[11px] text-slate-500 mb-1.5">
                8 至 64 位，须同时包含至少 1 个英文字母和 1 个数字
              </span>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="register-password"
                  name="new-password"
                  type={showRegPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={64}
                  pattern="(?=.*[A-Za-z])(?=.*\d).{8,64}"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="请输入至少 8 位包含字母与数字的密码"
                  autoComplete="new-password"
                  enterKeyHint="done"
                  aria-describedby="register-password-hint"
                  className="auth-field-input w-full pl-9 pr-9 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 bg-white transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowRegPassword((prev) => !prev)}
                  aria-label={showRegPassword ? '隐藏密码' : '显示密码'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded"
                >
                  {showRegPassword ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loadingRegister}
              className="w-full py-2.5 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-medium text-xs shadow-sm flex items-center justify-center gap-1.5 transition disabled:opacity-60"
            >
              {loadingRegister ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
              {loadingRegister ? '创建账号中...' : '注册并进入'}
            </button>

            <p className="text-[11px] text-slate-500 text-center leading-relaxed bg-slate-50 border border-slate-200/70 rounded-lg px-3 py-2">
              新注册账号拥有独立个人日程空间与 100,000 每日 Token 额度（普通用户权限）
            </p>
          </form>
        )}

        {/* 当前登录状态卡片（若已登录） */}
        {currentUser && (
          <div className="pt-4 border-t border-slate-100 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700">
                  {currentUser.role}
                </span>
                <span className="font-semibold text-slate-900">{currentUser.username}</span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="text-slate-400 hover:text-rose-600 flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                退出
              </button>
            </div>

            <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200/70 space-y-1">
              <div className="flex justify-between text-slate-500 text-[11px]">
                <span>今日 Token 额度</span>
                <span className="font-mono">
                  {currentUser.todayTokensUsed} / {currentUser.dailyTokenLimit}
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-teal-600 rounded-full"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (currentUser.todayTokensUsed /
                          Math.max(1, currentUser.dailyTokenLimit)) *
                          100
                      )
                    )}%`,
                  }}
                />
              </div>
            </div>

            {models.length > 0 && (
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">切换偏好模型</label>
                <CustomSelect
                  value={currentUser.preferredModelId ?? ''}
                  disabled={switchingModel}
                  size="sm"
                  className="w-full"
                  ariaLabel="切换偏好模型"
                  onChange={(val) => {
                    const num = Number(val);
                    if (!isNaN(num) && num !== 0) {
                      void handleSelectModel(num);
                    }
                  }}
                  options={[
                    { value: '', label: `默认模型 (${models[0]?.name})` },
                    ...models.map((m) => ({ value: m.id, label: m.name, description: m.model })),
                  ]}
                />
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => navigate('/calendar')}
                className="flex-1 btn-primary bg-teal-600 hover:bg-teal-700 py-2 text-xs"
              >
                进入学期日历
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              {currentUser.role === 'ADMIN' && (
                <button
                  type="button"
                  onClick={() => navigate('/admin')}
                  className="btn-secondary py-2 px-3 text-xs"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
                  管理
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AuthPage;
