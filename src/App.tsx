import React, { useState, useEffect, useMemo } from 'react';
import { 
  auth, 
  db, 
  signInWithPopup, 
  googleProvider, 
  signOut, 
  onSnapshot, 
  doc, 
  setDoc, 
  getDoc,
  collection, 
  query, 
  where, 
  addDoc, 
  updateDoc,
  deleteDoc,
  Timestamp
} from './firebase';
import { 
  Shirt, 
  Calendar, 
  LayoutDashboard, 
  Plus, 
  LogOut, 
  CloudSun, 
  Loader2, 
  Trash2, 
  CheckCircle2, 
  XCircle,
  Camera,
  Search,
  Filter,
  User as UserIcon,
  ChevronRight,
  ChevronLeft,
  Upload,
  Link as LinkIcon,
  RefreshCw,
  FlipHorizontal,
  Sparkles,
  Eye,
  Image as ImageIcon,
  RotateCw,
  ChevronUp,
  ChevronDown,
  X,
  Check
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useRef } from 'react';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, addMonths, subMonths } from 'date-fns';
import { 
  analyzeClothingImage, 
  analyzeBulkClothingImage,
  suggestOutfit, 
  getStyleGaps, 
  generateReferenceImage,
  chatWithStylist
} from './services/geminiService';

// Firestore Error Handling
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    providerInfo: any[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  // If the user is not authenticated, ignore permission errors as they are likely due to logout
  if (!auth.currentUser && error instanceof Error && error.message.includes('insufficient permissions')) {
    console.warn('Ignored permission error during logout:', path);
    return;
  }

  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Error Boundary Component
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean, error: any }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      let errorMessage = "Something went wrong.";
      try {
        const parsed = JSON.parse(this.state.error.message);
        if (parsed.error && parsed.operationType) {
          errorMessage = `Firestore ${parsed.operationType} failed: ${parsed.error}`;
        }
      } catch (e) {
        errorMessage = this.state.error.message || errorMessage;
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-zinc-50 p-6">
          <div className="max-w-md w-full bg-white p-8 rounded-[2.5rem] border border-zinc-100 shadow-xl text-center space-y-6">
            <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center mx-auto">
              <XCircle className="text-red-500 w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h2 className="text-2xl font-display font-bold">Application Error</h2>
              <p className="text-zinc-500 text-sm">{errorMessage}</p>
            </div>
            <Button onClick={() => window.location.reload()} className="w-full py-4">
              Reload Application
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Types
interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  preferences?: {
    style: string;
    location: string;
  };
}

interface WardrobeItem {
  id: string;
  ownerUid: string;
  imageUrl: string;
  name?: string;
  category: "top" | "bottom" | "outerwear" | "shoes" | "accessory";
  color: string;
  season: "spring" | "summer" | "fall" | "winter" | "all";
  occasion: "casual" | "formal" | "sport" | "business" | "party";
  material?: string;
  brand?: string;
  price?: number;
  purchaseDate?: string;
  tags: string[];
  createdAt: any;
}

interface OutfitSuggestion {
  id: string;
  ownerUid: string;
  date: string;
  items: string[];
  reasoning: string;
  weather?: any;
  occasion: string;
  status: "suggested" | "worn" | "skipped";
  createdAt: any;
}

// Components
const Button = ({ children, onClick, variant = 'primary', className = '', disabled = false, loading = false }: any) => {
  const variants: any = {
    primary: 'bg-zinc-900 text-white hover:bg-black shadow-sm active:scale-[0.98]',
    secondary: 'bg-white text-zinc-900 border border-zinc-200 hover:bg-zinc-50 shadow-sm active:scale-[0.98]',
    danger: 'bg-red-500 text-white hover:bg-red-600 shadow-sm active:scale-[0.98]',
    ghost: 'bg-transparent text-zinc-600 hover:bg-zinc-100 active:scale-[0.98]'
  };
  
  return (
    <button 
      onClick={onClick} 
      disabled={disabled || loading}
      className={`px-5 py-2.5 rounded-2xl font-medium transition-all duration-200 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${className}`}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin" />}
      {children}
    </button>
  );
};

const Card = ({ children, className = '', hover = true }: any) => (
  <motion.div 
    whileHover={hover ? { y: -4, boxShadow: "0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)" } : {}}
    className={`bg-white rounded-3xl border border-zinc-100 shadow-sm overflow-hidden transition-shadow ${className}`}
  >
    {children}
  </motion.div>
);

// AI Suggestion Assistant Typing Animation
function TypingIndicator() {
  return (
    <div className="flex gap-1 p-2 bg-zinc-100 rounded-full w-fit">
      {[0, 1, 2].map((i) => (
        <motion.div
          key={i}
          animate={{ y: [0, -4, 0] }}
          transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.1 }}
          className="w-1.5 h-1.5 bg-zinc-400 rounded-full"
        />
      ))}
    </div>
  );
}

// Style Score Progress Animation
function StyleScore({ score }: { score: number }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">Style Score</p>
        <p className="text-sm font-bold text-zinc-900">{score}/100</p>
      </div>
      <div className="h-2 bg-zinc-100 rounded-full overflow-hidden">
        <motion.div 
          initial={{ width: 0 }}
          animate={{ width: `${score}%` }}
          transition={{ duration: 1.5, ease: "easeOut" }}
          className="h-full bg-zinc-900 rounded-full shadow-[0_0_10px_rgba(0,0,0,0.1)]"
        />
      </div>
    </div>
  );
}

// Badge Unlock Animation
function Badge({ icon, label, unlocked = false }: { icon: React.ReactNode, label: string, unlocked?: boolean }) {
  return (
    <motion.div 
      whileHover={unlocked ? { scale: 1.1, rotate: 5 } : {}}
      className={`relative flex flex-col items-center gap-2 p-4 rounded-3xl border transition-all duration-500 ${
        unlocked 
          ? 'bg-white border-zinc-100 shadow-xl' 
          : 'bg-zinc-50 border-transparent opacity-40 grayscale'
      }`}
    >
      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${unlocked ? 'bg-zinc-900 text-white shadow-lg' : 'bg-zinc-200 text-zinc-400'}`}>
        {icon}
      </div>
      <span className="text-[8px] font-bold uppercase tracking-widest text-center leading-tight">{label}</span>
      {unlocked && (
        <motion.div 
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          className="absolute -top-1 -right-1 bg-green-500 text-white p-1 rounded-full shadow-md"
        >
          <CheckCircle2 size={10} strokeWidth={4} />
        </motion.div>
      )}
    </motion.div>
  );
}

export default function AppWrapper() {
  return (
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}

// Style Assistant Component (Chat Interface)
function StyleAssistant({ wardrobe }: { wardrobe: any[] }) {
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant', content: string }[]>([
    { role: 'assistant', content: "Hey there! I'm your AI Style Assistant. Need help picking an outfit or want to know what's missing from your wardrobe? Ask me anything! ✨" }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || loading) return;

    const userMessage = { role: 'user' as const, content: input };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      const response = await chatWithStylist([...messages, userMessage], wardrobe);
      setMessages(prev => [...prev, { role: 'assistant', content: response }]);
    } catch (error) {
      console.error("Chat error:", error);
      setMessages(prev => [...prev, { role: 'assistant', content: "Sorry, I'm having a bit of a style crisis myself. Try again in a second! 😅" }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="max-w-4xl mx-auto h-[70vh] flex flex-col bg-white rounded-[3rem] border border-zinc-100 shadow-2xl overflow-hidden"
    >
      <div className="p-8 border-b border-zinc-50 flex items-center justify-between bg-zinc-900 text-white">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-white/10 rounded-2xl flex items-center justify-center">
            <Sparkles className="text-white w-6 h-6" />
          </div>
          <div>
            <h3 className="text-xl font-display font-bold">AI Style Assistant</h3>
            <p className="text-xs text-zinc-400 font-medium uppercase tracking-widest">Always Online</p>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-8 space-y-6 no-scrollbar">
        <AnimatePresence mode="popLayout">
          {messages.map((m, idx) => (
            <motion.div
              key={idx}
              initial={{ opacity: 0, y: 10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: "spring", damping: 20, stiffness: 200 }}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div className={`max-w-[85%] px-6 py-4 rounded-3xl text-sm shadow-sm leading-relaxed ${
                m.role === 'user' 
                  ? 'bg-zinc-900 text-white rounded-tr-none' 
                  : 'bg-zinc-50 border border-zinc-100 text-zinc-800 rounded-tl-none'
              }`}>
                {m.content}
                {m.role === 'assistant' && idx === messages.length - 1 && loading && (
                  <motion.span
                    animate={{ opacity: [1, 0] }}
                    transition={{ duration: 0.8, repeat: Infinity }}
                    className="inline-block w-1.5 h-4 bg-zinc-400 ml-1 translate-y-0.5"
                  />
                )}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
        {loading && messages[messages.length-1]?.role === 'user' && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex justify-start"
          >
            <div className="bg-zinc-50 border border-zinc-100 px-6 py-4 rounded-3xl rounded-tl-none shadow-sm">
              <TypingIndicator />
            </div>
          </motion.div>
        )}
        <div ref={chatEndRef} />
      </div>

      <div className="p-8 bg-zinc-50/50 border-t border-zinc-100">
        <div className="relative flex items-center gap-3">
          <input 
            type="text" 
            placeholder="Ask your stylist anything..." 
            className="flex-1 bg-white border border-zinc-200 rounded-2xl px-6 py-4 text-sm focus:outline-none focus:ring-4 focus:ring-black/5 transition-all shadow-sm"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
          />
          <Button 
            onClick={handleSend} 
            disabled={!input.trim() || loading}
            className="w-14 h-14 rounded-2xl flex items-center justify-center p-0 shadow-lg shadow-black/10"
          >
            <Sparkles size={20} />
          </Button>
        </div>
      </div>
    </motion.div>
  );
}

function App() {
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [outfits, setOutfits] = useState<OutfitSuggestion[]>([]);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [loading, setLoading] = useState(true);
  const [isAddingItem, setIsAddingItem] = useState(false);

  const wardrobeUnsubRef = useRef<(() => void) | null>(null);
  const outfitsUnsubRef = useRef<(() => void) | null>(null);

  // Auth Listener
  useEffect(() => {
    const unsubscribeAuth = auth.onAuthStateChanged(async (u) => {
      // Cleanup previous listeners
      if (wardrobeUnsubRef.current) {
        wardrobeUnsubRef.current();
        wardrobeUnsubRef.current = null;
      }
      if (outfitsUnsubRef.current) {
        outfitsUnsubRef.current();
        outfitsUnsubRef.current = null;
      }

      setUser(u);
      if (u) {
        // Fetch/Create Profile
        const profileRef = doc(db, 'users', u.uid);
        const profileSnap = await getDoc(profileRef);
        
        if (!profileSnap.exists()) {
          const newProfile = {
            uid: u.uid,
            displayName: u.displayName || 'User',
            email: u.email || '',
            photoURL: u.photoURL || '',
            preferences: { style: 'casual', location: 'New York' },
            createdAt: Timestamp.now()
          };
          try {
            await setDoc(profileRef, newProfile);
            setProfile(newProfile as any);
          } catch (error) {
            handleFirestoreError(error, OperationType.WRITE, `users/${u.uid}`);
          }
        } else {
          setProfile(profileSnap.data() as UserProfile);
        }

        // Listen to Wardrobe
        wardrobeUnsubRef.current = onSnapshot(
          collection(db, 'users', u.uid, 'wardrobe'),
          (snapshot) => {
            setWardrobe(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as WardrobeItem)));
          },
          (error) => {
            handleFirestoreError(error, OperationType.LIST, `users/${u.uid}/wardrobe`);
          }
        );

        // Listen to Outfits
        outfitsUnsubRef.current = onSnapshot(
          collection(db, 'users', u.uid, 'outfits'),
          (snapshot) => {
            setOutfits(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as OutfitSuggestion)));
          },
          (error) => {
            handleFirestoreError(error, OperationType.LIST, `users/${u.uid}/outfits`);
          }
        );

        setLoading(false);
      } else {
        setProfile(null);
        setWardrobe([]);
        setOutfits([]);
        setLoading(false);
      }
    });

    return () => {
      unsubscribeAuth();
      if (wardrobeUnsubRef.current) wardrobeUnsubRef.current();
      if (outfitsUnsubRef.current) outfitsUnsubRef.current();
    };
  }, []);

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error("Login failed", error);
    }
  };

  const handleLogout = () => signOut(auth);

  const wardrobeStats = useMemo(() => {
    const totalValue = wardrobe.reduce((sum, item) => sum + (item.price || 0), 0);
    
    const itemUsage: Record<string, number> = {};
    outfits.forEach(outfit => {
      outfit.items.forEach(itemId => {
        itemUsage[itemId] = (itemUsage[itemId] || 0) + 1;
      });
    });

    const sortedItems = Object.entries(itemUsage).sort((a, b) => b[1] - a[1]);
    const mostUsedIds = sortedItems.slice(0, 3).map(entry => entry[0]);
    
    // Least used: items in wardrobe but not in itemUsage, or lowest in itemUsage
    const unusedItems = wardrobe.filter(item => !itemUsage[item.id]);
    const leastUsedIds = unusedItems.length >= 3 
      ? unusedItems.slice(0, 3).map(i => i.id)
      : [...unusedItems.map(i => i.id), ...sortedItems.reverse().slice(0, 3 - unusedItems.length).map(e => e[0])];

    return {
      totalValue,
      mostUsed: wardrobe.filter(item => mostUsedIds.includes(item.id)),
      leastUsed: wardrobe.filter(item => leastUsedIds.includes(item.id))
    };
  }, [wardrobe, outfits]);

  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-zinc-50">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F9F9F8] flex flex-col items-center justify-center p-6 relative overflow-hidden">
        {/* Decorative elements */}
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-zinc-200/30 rounded-full blur-3xl" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-zinc-200/30 rounded-full blur-3xl" />
        
        <motion.div 
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          className="max-w-md w-full text-center space-y-10 relative z-10"
        >
          <div className="space-y-6">
            <motion.div 
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.2, duration: 0.5 }}
              className="w-20 h-20 bg-zinc-900 rounded-[2.5rem] flex items-center justify-center mx-auto shadow-2xl shadow-black/20"
            >
              <Shirt className="text-white w-10 h-10" />
            </motion.div>
            <div className="space-y-4">
              <h1 className="text-5xl font-display font-bold tracking-tight text-zinc-900">SmartWardrobe</h1>
              <p className="text-zinc-500 text-lg leading-relaxed">Your digital stylist powered by AI. Organize your collection and get daily outfit suggestions.</p>
            </div>
          </div>
          <Button onClick={handleLogin} className="w-full py-5 text-xl rounded-3xl shadow-xl shadow-black/10">
            Get Started with Google
          </Button>
          <p className="text-zinc-400 text-sm">Join 10,000+ style enthusiasts</p>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 flex flex-col md:flex-row">
      {/* Sidebar */}
      <nav className="w-full md:w-72 bg-white border-b md:border-r border-zinc-100 p-6 flex flex-col gap-6 md:h-screen md:sticky md:top-0">
        <div className="flex items-center gap-4 px-2">
          <div className="w-12 h-12 bg-zinc-900 rounded-2xl flex items-center justify-center shadow-lg shadow-black/10">
            <Shirt className="text-white w-6 h-6" />
          </div>
          <div className="flex flex-col">
            <span className="font-display font-bold text-xl tracking-tight">SmartWardrobe</span>
            <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">AI Stylist</span>
          </div>
        </div>
        
        <div className="space-y-1">
          <NavItem active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} icon={<LayoutDashboard size={20} />} label="Dashboard" />
          <NavItem active={activeTab === 'wardrobe'} onClick={() => setActiveTab('wardrobe')} icon={<Shirt size={20} />} label="Wardrobe" />
          <NavItem active={activeTab === 'calendar'} onClick={() => setActiveTab('calendar')} icon={<Calendar size={20} />} label="Calendar" />
          <NavItem active={activeTab === 'consultant'} onClick={() => setActiveTab('consultant')} icon={<Sparkles size={20} />} label="AI Consultant" />
          <NavItem active={activeTab === 'assistant'} onClick={() => setActiveTab('assistant')} icon={<UserIcon size={20} />} label="AI Assistant" />
        </div>

        {/* Closet Value Hook - Moved up from bottom */}
        <motion.div 
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="px-4 py-5 bg-zinc-900 rounded-[2rem] text-white shadow-2xl shadow-black/20 relative overflow-hidden group"
        >
          <div className="absolute top-0 right-0 w-24 h-24 bg-white/5 rounded-full -mr-12 -mt-12 blur-2xl group-hover:bg-white/10 transition-all duration-500" />
          <div className="relative z-10 space-y-4">
            <div className="space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Closet Value</p>
              <h4 className="text-2xl font-display font-bold">${wardrobeStats.totalValue.toLocaleString()}</h4>
            </div>
            
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Most Loved</span>
                <div className="flex -space-x-2">
                  {wardrobeStats.mostUsed.length > 0 ? (
                    wardrobeStats.mostUsed.slice(0, 3).map((item, i) => (
                      <motion.img 
                        key={i} 
                        whileHover={{ y: -4, zIndex: 20 }}
                        src={item.imageUrl} 
                        className="w-6 h-6 rounded-full border-2 border-zinc-900 object-cover bg-zinc-800" 
                      />
                    ))
                  ) : (
                    <div className="w-6 h-6 rounded-full border-2 border-zinc-900 bg-zinc-800 flex items-center justify-center">
                      <Shirt size={10} className="text-zinc-600" />
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Least Worn</span>
                <div className="flex -space-x-2">
                  {wardrobeStats.leastUsed.length > 0 ? (
                    wardrobeStats.leastUsed.slice(0, 3).map((item, i) => (
                      <motion.img 
                        key={i} 
                        whileHover={{ y: -4, zIndex: 20 }}
                        src={item.imageUrl} 
                        className="w-6 h-6 rounded-full border-2 border-zinc-900 object-cover bg-zinc-800" 
                      />
                    ))
                  ) : (
                    <div className="w-6 h-6 rounded-full border-2 border-zinc-900 bg-zinc-800 flex items-center justify-center">
                      <Shirt size={10} className="text-zinc-600" />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </motion.div>
        
        <div className="mt-auto pt-6 border-t border-zinc-100 space-y-4">
          <div className="flex items-center gap-3 px-3 py-4 bg-zinc-50 rounded-2xl border border-zinc-100">
            <img src={user.photoURL} alt="" className="w-10 h-10 rounded-xl shadow-sm" referrerPolicy="no-referrer" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-outfit font-bold truncate text-zinc-900">{user.displayName}</p>
              <p className="text-[10px] font-medium text-zinc-400 truncate uppercase tracking-wider">Premium Member</p>
            </div>
          </div>
          <NavItem onClick={handleLogout} icon={<LogOut size={20} />} label="Sign Out" />
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-6 md:p-10">
        <AnimatePresence mode="wait">
          {activeTab === 'dashboard' && <Dashboard key="dash" wardrobe={wardrobe} outfits={outfits} user={user} profile={profile} setActiveTab={setActiveTab} />}
          {activeTab === 'wardrobe' && <Wardrobe key="ward" wardrobe={wardrobe} user={user} setIsAddingItem={setIsAddingItem} />}
          {activeTab === 'calendar' && <CalendarView key="cal" outfits={outfits} wardrobe={wardrobe} />}
          {activeTab === 'consultant' && <StyleConsultant key="cons" wardrobe={wardrobe} />}
          {activeTab === 'assistant' && <StyleAssistant key="assist" wardrobe={wardrobe} />}
        </AnimatePresence>
      </main>

      {/* Add Item Modal */}
      <AnimatePresence>
        {isAddingItem && (
          <AddItemModal 
            onClose={() => setIsAddingItem(false)} 
            user={user} 
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function NavItem({ icon, label, active, onClick }: any) {
  return (
    <motion.button 
      whileHover={{ x: 4 }}
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl transition-all duration-300 relative group ${
        active 
          ? 'bg-zinc-900 text-white font-semibold shadow-lg shadow-black/20' 
          : 'text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900'
      }`}
    >
      {active && (
        <motion.div 
          layoutId="activeGlow"
          className="absolute inset-0 rounded-2xl bg-zinc-900 blur-md opacity-20 -z-10"
        />
      )}
      <motion.div
        whileHover={{ rotate: [0, -10, 10, 0] }}
        transition={{ duration: 0.3 }}
        className={active ? 'text-white' : 'text-zinc-400 group-hover:text-zinc-900'}
      >
        {icon}
      </motion.div>
      <span className="text-sm">{label}</span>
      {active && (
        <motion.div 
          layoutId="activeIndicator"
          className="ml-auto w-1.5 h-1.5 rounded-full bg-white"
        />
      )}
    </motion.button>
  );
}

// Dashboard Component
function Dashboard({ wardrobe, outfits, user, profile, setActiveTab }: any) {
  const [suggestion, setSuggestion] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [thinkingMessage, setThinkingMessage] = useState('');
  const [selectedOccasion, setSelectedOccasion] = useState('casual');
  const today = format(new Date(), 'yyyy-MM-dd');
  const todaysOutfit = outfits.find((o: any) => o.date === today);

  const generateDailyOutfit = async () => {
    if (wardrobe.length < 2) {
      alert("Add at least 2 items to your wardrobe first!");
      return;
    }
    setLoading(true);
    
    const messages = [
      "Scanning your wardrobe...",
      "Checking the weather...",
      "Matching colors and styles...",
      "Curating the perfect look...",
      "Finalizing your suggestion..."
    ];

    let msgIdx = 0;
    const interval = setInterval(() => {
      setThinkingMessage(messages[msgIdx % messages.length]);
      msgIdx++;
    }, 1500);

    try {
      const weather = "Sunny, 22°C"; // Mock weather
      const excludedItemIds = todaysOutfit?.items || [];
      const result = await suggestOutfit(wardrobe, weather, selectedOccasion, profile?.preferences?.style || 'casual', excludedItemIds);
      
      const newOutfit = {
        ownerUid: user.uid,
        date: today,
        items: result.itemIds,
        reasoning: result.reasoning,
        occasion: result.occasion,
        status: 'suggested',
        createdAt: Timestamp.now()
      };
      
      try {
        // If today's outfit exists, we might want to delete it or update it. 
        // For simplicity, let's just add a new one and the UI will pick the latest or we can delete previous ones.
        // Actually, let's delete the previous one for today if it exists to keep it clean.
        if (todaysOutfit) {
          await deleteDoc(doc(db, 'users', user.uid, 'outfits', todaysOutfit.id));
        }
        await addDoc(collection(db, 'users', user.uid, 'outfits'), newOutfit);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}/outfits`);
      }
    } catch (error) {
      console.error("Failed to suggest outfit", error);
    } finally {
      clearInterval(interval);
      setLoading(false);
      setThinkingMessage('');
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="space-y-10 max-w-6xl mx-auto"
    >
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-1">
          <h2 className="text-5xl font-display font-bold text-zinc-900 tracking-tight leading-none">
            What should I wear today?
          </h2>
          <p className="text-zinc-500 font-medium text-lg">Your personal style overview for {format(new Date(), 'MMMM do')}.</p>
        </div>
        <div className="flex items-center gap-4">
          <motion.div 
            animate={{ scale: [1, 1.05, 1] }}
            transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
            className="hidden md:flex items-center gap-2 bg-white px-5 py-3 rounded-2xl border border-zinc-100 shadow-sm"
          >
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 20, repeat: Infinity, ease: "linear" }}
            >
              <CloudSun className="text-orange-400 w-5 h-5" />
            </motion.div>
            <span className="text-sm font-bold">22°C Sunny</span>
          </motion.div>
          <Button 
            onClick={generateDailyOutfit} 
            loading={loading}
            className="px-8 py-4 rounded-2xl shadow-xl shadow-black/10 bg-zinc-900 text-white hover:scale-[1.02] transition-transform"
          >
            <Sparkles size={18} /> Get Suggestion
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Today's Outfit */}
        <Card className="lg:col-span-8 p-8 space-y-8" hover={false}>
          <div className="flex items-center justify-between border-b border-zinc-50 pb-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-zinc-50 rounded-xl flex items-center justify-center">
                <Shirt className="text-zinc-900 w-5 h-5" />
              </div>
              <h3 className="text-2xl font-display font-bold">Today's Vibe</h3>
            </div>
            <span className="text-xs font-bold uppercase tracking-widest text-zinc-400">{todaysOutfit ? todaysOutfit.occasion : 'Casual'}</span>
          </div>

          {todaysOutfit ? (
            todaysOutfit.items.length > 0 ? (
              <motion.div 
                key={todaysOutfit.id}
                initial={{ opacity: 0, x: 20, rotate: 2 }}
                animate={{ opacity: 1, x: 0, rotate: 0 }}
                transition={{ type: "spring", damping: 20, stiffness: 100 }}
                className="space-y-8"
              >
                <div className="flex items-center justify-between">
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">AI Stylist Note</p>
                    <motion.p 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: 0.5 }}
                      className="text-sm text-zinc-600 italic leading-relaxed max-w-lg"
                    >
                      "{todaysOutfit.reasoning}"
                    </motion.p>
                  </div>
                  <div className="flex items-center gap-4">
                    <Button 
                      variant="ghost" 
                      onClick={generateDailyOutfit} 
                      loading={loading}
                      className="text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 rounded-xl px-3"
                    >
                      <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                      <span className="text-[10px] font-bold uppercase tracking-widest">Shuffle</span>
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
                  {todaysOutfit.items.map((itemId: string, idx: number) => {
                    const item = wardrobe.find((w: any) => w.id === itemId);
                    return item ? (
                      <motion.div 
                        key={itemId}
                        initial={{ opacity: 0, y: 20, scale: 0.8 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ 
                          delay: idx * 0.15,
                          type: "spring",
                          damping: 12,
                          stiffness: 100
                        }}
                        whileHover={{ y: -8, scale: 1.05 }}
                        className="group relative"
                      >
                        <div className="aspect-[3/4] rounded-2xl overflow-hidden border border-zinc-100 shadow-sm group-hover:shadow-xl transition-all">
                          <img src={item.imageUrl} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        </div>
                        <span className="absolute -bottom-2 -right-2 bg-white px-2 py-1 rounded-lg text-[10px] font-bold border border-zinc-100 shadow-sm uppercase">{item.category}</span>
                      </motion.div>
                    ) : null;
                  })}
                </div>
                <div className="bg-zinc-50/50 p-6 rounded-2xl border border-zinc-100/50 space-y-4">
                  <div className="flex flex-col gap-2">
                    <p className="text-[8px] font-bold uppercase tracking-widest text-zinc-400">Change Occasion</p>
                    <div className="flex flex-wrap gap-2">
                      {['casual', 'formal', 'sport', 'business', 'party'].map(occ => (
                        <button
                          key={occ}
                          onClick={() => setSelectedOccasion(occ)}
                          className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all ${
                            selectedOccasion === occ 
                              ? 'bg-zinc-900 text-white shadow-sm' 
                              : 'bg-white text-zinc-400 border border-zinc-100 hover:text-zinc-600'
                          }`}
                        >
                          {occ}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-4">
                  <Button variant="secondary" onClick={generateDailyOutfit} loading={loading} className="flex-1 py-4 rounded-2xl">Refresh Suggestion</Button>
                </div>
              </motion.div>
            ) : (
              <div className="py-20 text-center space-y-6">
                <div className="w-20 h-20 bg-zinc-50 rounded-[2rem] flex items-center justify-center mx-auto">
                  <XCircle className="w-10 h-10 text-zinc-300" />
                </div>
                <div className="space-y-2">
                  <h4 className="text-xl font-display font-bold">Nothing found for "{selectedOccasion}"</h4>
                  <p className="text-zinc-500 text-sm max-w-xs mx-auto">
                    Looks like your wardrobe is missing some {selectedOccasion} gear. Try another occasion or add more items!
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {['casual', 'formal', 'sport', 'business', 'party'].map(occ => (
                    <button
                      key={occ}
                      onClick={() => setSelectedOccasion(occ)}
                      className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all ${
                        selectedOccasion === occ 
                          ? 'bg-zinc-900 text-white shadow-sm' 
                          : 'bg-white text-zinc-400 border border-zinc-100 hover:text-zinc-600'
                      }`}
                    >
                      {occ}
                    </button>
                  ))}
                </div>
                <Button variant="secondary" onClick={generateDailyOutfit} loading={loading} className="px-8 py-4 rounded-2xl">Try Again</Button>
              </div>
            )
          ) : (
            <div className="py-20 text-center space-y-8">
              <div className="w-20 h-20 bg-zinc-50 rounded-[2rem] flex items-center justify-center mx-auto">
                {loading ? (
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                  >
                    <Loader2 className="w-10 h-10 text-zinc-900" />
                  </motion.div>
                ) : (
                  <motion.div
                    animate={{ y: [0, -10, 0] }}
                    transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
                  >
                    <Shirt className="text-zinc-300 w-10 h-10" />
                  </motion.div>
                )}
              </div>
              <div className="space-y-4">
                <div className="flex flex-col items-center gap-2">
                  <p className="text-zinc-900 font-bold text-xl">
                    {loading ? thinkingMessage : "Ready for a new look? Okay, okay!"}
                  </p>
                  {loading && <TypingIndicator />}
                </div>
                <p className="text-zinc-500 max-w-xs mx-auto text-sm">
                  {loading ? "Our AI is chillin' and pickin' the best match for you." : "Pick an occasion and we'll find something cool in your closet. No stress!"}
                </p>
              </div>
              
              {!loading && (
                <div className="space-y-6">
                  <div className="flex flex-wrap justify-center gap-2 max-w-sm mx-auto">
                    {['casual', 'formal', 'sport', 'business', 'party'].map(occ => (
                      <button
                        key={occ}
                        onClick={() => setSelectedOccasion(occ)}
                        className={`px-4 py-2 rounded-xl text-[10px] font-bold uppercase tracking-widest transition-all ${
                          selectedOccasion === occ 
                            ? 'bg-zinc-900 text-white shadow-md' 
                            : 'bg-zinc-50 text-zinc-400 border border-zinc-100 hover:text-zinc-600'
                        }`}
                      >
                        {occ}
                      </button>
                    ))}
                  </div>
                  <Button onClick={generateDailyOutfit} loading={loading} className="px-8 py-4 rounded-2xl">Generate {selectedOccasion} Look</Button>
                </div>
              )}
            </div>
          )}
        </Card>

        {/* Stats & Tips */}
        <div className="lg:col-span-4 space-y-8">
          {/* Recently Added */}
          <Card className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">Recently Added</p>
              <button onClick={() => setActiveTab('wardrobe')} className="text-[10px] font-bold text-zinc-900 hover:underline">View All</button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {wardrobe.slice(0, 3).map((item: any) => (
                <div key={item.id} className="group relative aspect-square rounded-xl overflow-hidden border border-zinc-100">
                  <img src={item.imageUrl} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  {item.name && (
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center p-2">
                      <p className="text-[8px] text-white font-bold text-center truncate">{item.name}</p>
                    </div>
                  )}
                </div>
              ))}
              {wardrobe.length === 0 && (
                <div className="col-span-3 py-4 text-center border-2 border-dashed border-zinc-100 rounded-xl">
                  <p className="text-[10px] text-zinc-400 font-bold uppercase">Empty</p>
                </div>
              )}
            </div>
          </Card>

          <div className="grid grid-cols-2 lg:grid-cols-1 gap-4">
            <Card className="p-6 space-y-4">
              <StyleScore score={Math.min(100, Math.floor((wardrobe.length / 20) * 100))} />
              <div className="flex items-center justify-between pt-2 border-t border-zinc-50">
                <p className="text-[8px] font-bold uppercase tracking-widest text-zinc-400">Next Milestone</p>
                <p className="text-[8px] font-bold text-zinc-900">20 Items</p>
              </div>
            </Card>
            
            <Card className="p-6 space-y-4">
              <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">Achievements</p>
              <div className="grid grid-cols-3 gap-2">
                <Badge icon={<Shirt size={14} />} label="Collector" unlocked={wardrobe.length >= 5} />
                <Badge icon={<Sparkles size={14} />} label="Trendsetter" unlocked={outfits.length >= 3} />
                <Badge icon={<CheckCircle2 size={14} />} label="Organized" unlocked={wardrobe.length >= 10} />
              </div>
            </Card>
          </div>
          
          {/* Recent Suggestions */}
          <Card className="p-6 space-y-4">
            <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">Recent Suggestions</p>
            <div className="space-y-3">
              {outfits.filter((o: any) => o.date !== today).slice(0, 2).map((o: any) => (
                <div key={o.id} className="flex items-center gap-3 p-2 rounded-xl hover:bg-zinc-50 transition-colors cursor-pointer">
                  <div className="flex -space-x-2">
                    {o.items.slice(0, 2).map((itemId: string) => {
                      const item = wardrobe.find((w: any) => w.id === itemId);
                      return item ? <img key={itemId} src={item.imageUrl} className="w-8 h-8 rounded-lg border-2 border-white object-cover" referrerPolicy="no-referrer" /> : null;
                    })}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[10px] font-bold text-zinc-900 truncate">{format(new Date(o.date), 'MMM do')}</p>
                    <p className="text-[8px] text-zinc-400 font-bold uppercase tracking-tighter">{o.occasion}</p>
                  </div>
                </div>
              ))}
              {outfits.length <= 1 && (
                <p className="text-[10px] text-zinc-400 font-medium">No past suggestions yet.</p>
              )}
            </div>
          </Card>

          <Card className="p-8 bg-zinc-900 text-white space-y-4 relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4 opacity-10">
              <Sparkles size={80} />
            </div>
            <p className="text-xs font-bold uppercase tracking-widest text-zinc-500">Style Consultant</p>
            <h4 className="text-xl font-display font-bold">Elevate Your Look</h4>
            <p className="text-sm text-zinc-400 leading-relaxed">Let our AI analyze your wardrobe gaps and suggest the perfect pieces to complete your collection.</p>
            <div className="pt-4">
              <button 
                onClick={() => setActiveTab('consultant')}
                className="text-xs font-bold uppercase tracking-widest hover:text-white/80 transition-colors flex items-center gap-2"
              >
                Start Analysis <ChevronRight size={14} />
              </button>
            </div>
          </Card>
        </div>
      </div>

    </motion.div>
  );
}

// Wardrobe Component
function Wardrobe({ wardrobe, setIsAddingItem, user }: any) {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedItems, setSelectedItems] = useState<string[]>([]);

  const toggleItemSelection = (id: string) => {
    setSelectedItems(prev => 
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const filteredItems = wardrobe.filter((item: any) => {
    const matchesFilter = filter === 'all' || item.category === filter;
    const matchesSearch = (item.name?.toLowerCase().includes(search.toLowerCase()) || false) ||
                         item.tags.some((t: string) => t.toLowerCase().includes(search.toLowerCase())) || 
                         item.color.toLowerCase().includes(search.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'wardrobe', id));
      setDeletingId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${user.uid}/wardrobe/${id}`);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="space-y-10 max-w-7xl mx-auto"
    >
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-1">
          <h2 className="text-4xl font-display font-bold text-zinc-900">Your Wardrobe</h2>
          <p className="text-zinc-500 font-medium">Curating {wardrobe.length} pieces of your unique style.</p>
        </div>
        <Button onClick={() => setIsAddingItem(true)} className="md:w-auto px-8 py-4 rounded-2xl shadow-lg shadow-black/5">
          <Plus size={20} /> Add New Piece
        </Button>
      </header>

      <div className="flex flex-col lg:flex-row gap-6 items-center">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" size={20} />
          <input 
            type="text" 
            placeholder="Search by color, tag, or occasion..." 
            className="w-full pl-12 pr-6 py-4 bg-white border border-zinc-100 rounded-3xl shadow-sm focus:outline-none focus:ring-4 focus:ring-black/5 transition-all"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex gap-2 overflow-x-auto pb-4 lg:pb-0 no-scrollbar w-full lg:w-auto">
          {['all', 'top', 'bottom', 'outerwear', 'shoes', 'accessory'].map(cat => (
            <button
              key={cat}
              onClick={() => setFilter(cat)}
              className={`px-6 py-3 rounded-2xl text-xs font-bold uppercase tracking-widest transition-all ${
                filter === cat 
                  ? 'bg-zinc-900 text-white shadow-md' 
                  : 'bg-white text-zinc-400 border border-zinc-100 hover:border-zinc-300 hover:text-zinc-600'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-8">
        {filteredItems.map((item: any) => (
          <motion.div 
            layout 
            key={item.id}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            whileHover={{ y: -8 }}
            className={`group relative aspect-[3/4] rounded-[2.5rem] overflow-hidden border-2 transition-all duration-300 cursor-pointer ${
              selectedItems.includes(item.id) 
                ? 'border-zinc-900 ring-8 ring-zinc-900/5 shadow-2xl scale-[1.02]' 
                : 'border-transparent shadow-md hover:shadow-xl'
            }`}
            onClick={() => toggleItemSelection(item.id)}
          >
            <img 
              src={item.imageUrl} 
              alt="" 
              className={`w-full h-full object-cover transition-transform duration-700 ${selectedItems.includes(item.id) ? 'scale-110' : 'group-hover:scale-110'}`} 
              referrerPolicy="no-referrer" 
            />
            
            <AnimatePresence>
              {selectedItems.includes(item.id) && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.5, rotate: -45 }}
                  animate={{ opacity: 1, scale: 1, rotate: 0 }}
                  exit={{ opacity: 0, scale: 0.5, rotate: 45 }}
                  className="absolute top-4 right-4 bg-zinc-900 text-white p-2 rounded-2xl shadow-xl z-20"
                >
                  <Check size={16} strokeWidth={3} />
                </motion.div>
              )}
            </AnimatePresence>

            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-all duration-300 flex flex-col justify-end p-6">
              <div className="space-y-3">
                {item.name && (
                  <p className="text-white font-display font-bold text-lg leading-tight">{item.name}</p>
                )}
                <div className="flex flex-wrap gap-1">
                  {item.brand && (
                    <span className="text-[8px] font-bold uppercase tracking-widest text-white bg-black/40 backdrop-blur-md px-2 py-1 rounded-md">
                      {item.brand}
                    </span>
                  )}
                  {item.tags.slice(0, 2).map((t: string) => (
                    <span key={t} className="text-[8px] font-bold uppercase tracking-widest text-white/70 bg-white/10 backdrop-blur-md px-2 py-1 rounded-md">
                      #{t}
                    </span>
                  ))}
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-white text-[10px] font-bold uppercase tracking-widest bg-white/20 backdrop-blur-md px-3 py-1.5 rounded-xl">
                    {item.category}
                  </span>
                  <div className="flex gap-2">
                    {deletingId === item.id ? (
                      <div className="flex gap-1 animate-in fade-in slide-in-from-right-2">
                        <button 
                          onClick={(e) => { e.stopPropagation(); setDeletingId(null); }}
                          className="p-2 bg-white/20 backdrop-blur-md text-white rounded-xl hover:bg-white/30 transition-colors"
                        >
                          <X size={14} />
                        </button>
                        <button 
                          onClick={(e) => { e.stopPropagation(); handleDelete(item.id); }}
                          className="p-2 bg-red-500 text-white rounded-xl hover:bg-red-600 transition-colors"
                        >
                          <Check size={14} />
                        </button>
                      </div>
                    ) : (
                      <button 
                        onClick={(e) => { e.stopPropagation(); setDeletingId(item.id); }}
                        className="p-2.5 bg-white/10 backdrop-blur-md text-white rounded-xl hover:bg-red-500 transition-colors"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        ))}
        {wardrobe.length === 0 && (
          <div className="col-span-full py-32 text-center space-y-8 bg-white rounded-[3rem] border border-zinc-100 shadow-sm">
            <motion.div 
              animate={{ 
                y: [0, -15, 0],
                rotate: [0, 5, -5, 0]
              }}
              transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
              className="w-24 h-24 bg-zinc-50 rounded-[2.5rem] flex items-center justify-center mx-auto border border-zinc-100"
            >
              <Shirt className="text-zinc-200 w-12 h-12" />
            </motion.div>
            <div className="space-y-2">
              <h3 className="text-2xl font-display font-bold text-zinc-900">Your wardrobe is empty</h3>
              <p className="text-zinc-500 max-w-xs mx-auto text-sm">Add some items to start getting personalized outfit suggestions and style advice.</p>
            </div>
            <Button onClick={() => setIsAddingItem(true)} className="px-10 py-4 rounded-2xl shadow-xl shadow-black/5">
              <Plus size={20} /> Add Your First Item
            </Button>
          </div>
        )}
      </div>
    </motion.div>
  );
}

// Calendar View Component
function CalendarView({ outfits, wardrobe }: any) {
  const [currentDate, setCurrentDate] = useState(new Date());
  
  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(monthStart);
  const calendarDays = eachDayOfInterval({ start: monthStart, end: monthEnd });

  const nextMonth = () => setCurrentDate(addMonths(currentDate, 1));
  const prevMonth = () => setCurrentDate(subMonths(currentDate, 1));

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="space-y-10 max-w-5xl mx-auto"
    >
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-1">
          <h2 className="text-4xl font-display font-bold text-zinc-900">Style Calendar</h2>
          <p className="text-zinc-500 font-medium">Your fashion journey, day by day.</p>
        </div>
        <div className="flex items-center gap-3 bg-white p-2 rounded-3xl border border-zinc-100 shadow-sm">
          <Button variant="ghost" onClick={prevMonth} className="px-3"><ChevronLeft size={20} /></Button>
          <span className="font-display font-bold px-4 min-w-[160px] text-center text-lg">{format(currentDate, 'MMMM yyyy')}</span>
          <Button variant="ghost" onClick={nextMonth} className="px-3"><ChevronRight size={20} /></Button>
        </div>
      </header>

      <div className="bg-white rounded-[2.5rem] border border-zinc-100 shadow-xl overflow-hidden">
        <div className="grid grid-cols-7 border-b border-zinc-50">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
            <div key={day} className="py-6 text-center text-[10px] font-bold text-zinc-400 uppercase tracking-[0.2em]">
              {day}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-px bg-zinc-50">
          {calendarDays.map((day, i) => {
            const dayStr = format(day, 'yyyy-MM-dd');
            const outfit = outfits.find((o: any) => o.date === dayStr);
            const isToday = isSameDay(day, new Date());
            
            return (
              <div 
                key={dayStr} 
                className={`bg-white min-h-[160px] p-4 flex flex-col gap-4 transition-colors hover:bg-zinc-50/50 ${i === 0 ? `col-start-${day.getDay() + 1}` : ''}`}
              >
                <span className={`text-sm font-bold ${isToday ? 'text-white w-8 h-8 bg-zinc-900 rounded-xl flex items-center justify-center shadow-lg shadow-black/20' : 'text-zinc-300'}`}>
                  {format(day, 'd')}
                </span>
                
                {outfit && (
                  <div className="space-y-3">
                    <div className="flex -space-x-3 overflow-hidden">
                      {outfit.items.slice(0, 3).map((itemId: string) => {
                        const item = wardrobe.find((w: any) => w.id === itemId);
                        return item ? (
                          <img 
                            key={itemId} 
                            src={item.imageUrl} 
                            className="w-10 h-10 rounded-xl border-2 border-white object-cover shadow-sm" 
                            referrerPolicy="no-referrer"
                          />
                        ) : null;
                      })}
                      {outfit.items.length > 3 && (
                        <div className="w-10 h-10 rounded-xl border-2 border-white bg-zinc-100 flex items-center justify-center text-[10px] font-bold text-zinc-500 shadow-sm">
                          +{outfit.items.length - 3}
                        </div>
                      )}
                    </div>
                    <p className="text-[8px] font-bold uppercase tracking-widest text-zinc-400 truncate">{outfit.occasion}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </motion.div>
  );
}

// Style Consultant Component
function StyleConsultant({ wardrobe }: { wardrobe: any[] }) {
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [generatingImages, setGeneratingImages] = useState<Record<number, boolean>>({});

  const analyzeWardrobe = async () => {
    setLoading(true);
    try {
      const gaps = await getStyleGaps(wardrobe);
      setSuggestions(gaps.map(g => ({ ...g, imageUrl: '' })));
      
      // Generate images for each suggestion
      gaps.forEach(async (gap, index) => {
        setGeneratingImages(prev => ({ ...prev, [index]: true }));
        try {
          const imageUrl = await generateReferenceImage(`${gap.title}: ${gap.description}`);
          setSuggestions(prev => {
            const newSuggestions = [...prev];
            if (newSuggestions[index]) {
              newSuggestions[index].imageUrl = imageUrl;
            }
            return newSuggestions;
          });
        } catch (err) {
          console.error("Failed to generate image for suggestion", err);
        } finally {
          setGeneratingImages(prev => ({ ...prev, [index]: false }));
        }
      });
    } catch (error) {
      console.error("Failed to get wardrobe suggestions", error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="space-y-10 max-w-5xl mx-auto"
    >
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-1">
          <h2 className="text-4xl font-display font-bold text-zinc-900">Style Consultant</h2>
          <p className="text-zinc-500 font-medium">AI-powered analysis of your wardrobe gaps.</p>
        </div>
        <Button 
          onClick={analyzeWardrobe} 
          loading={loading} 
          className="md:w-auto px-8 py-4 rounded-2xl shadow-lg shadow-black/5"
        >
          {suggestions.length > 0 ? <RefreshCw size={20} /> : <Sparkles size={20} />}
          {suggestions.length > 0 ? "Refresh Analysis" : "Analyze My Style"}
        </Button>
      </header>

      {suggestions.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {suggestions.map((suggestion, index) => (
            <motion.div
              key={index}
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ delay: index * 0.1, type: "spring", damping: 15 }}
            >
              <Card className="overflow-hidden border-none shadow-xl bg-white flex flex-col h-full group">
                <div className="aspect-square bg-zinc-50 relative overflow-hidden">
                  {generatingImages[index] || !suggestion.imageUrl ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                      <motion.div
                        animate={{ rotate: 360 }}
                        transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                      >
                        <Loader2 className="w-8 h-8 text-zinc-200" />
                      </motion.div>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-300">Generating Reference...</p>
                    </div>
                  ) : (
                    <img 
                      src={suggestion.imageUrl} 
                      alt={suggestion.title} 
                      className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <div className="absolute top-4 left-4">
                    <span className="px-3 py-1 bg-black/50 backdrop-blur-md text-white text-[8px] font-bold uppercase tracking-widest rounded-lg">
                      {suggestion.category}
                    </span>
                  </div>
                </div>
                <div className="p-6 flex-1 flex flex-col gap-3">
                  <h3 className="text-lg font-display font-bold text-zinc-900 leading-tight">{suggestion.title}</h3>
                  <p className="text-xs text-zinc-500 leading-relaxed flex-1">{suggestion.reasoning}</p>
                  <div className="pt-4 border-t border-zinc-50">
                    <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">AI Recommendation</p>
                    <motion.p 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: 0.5 }}
                      className="text-[10px] text-zinc-600 font-medium italic"
                    >
                      "{suggestion.description}"
                    </motion.p>
                  </div>
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      ) : !loading && (
        <div className="py-20 text-center space-y-8 bg-white rounded-[3rem] border border-zinc-100 shadow-sm">
          <motion.div 
            animate={{ 
              scale: [1, 1.1, 1],
              rotate: [0, 10, -10, 0]
            }}
            transition={{ duration: 5, repeat: Infinity }}
            className="w-24 h-24 bg-zinc-50 rounded-[2.5rem] flex items-center justify-center mx-auto"
          >
            <Sparkles className="text-zinc-200 w-12 h-12" />
          </motion.div>
          <div className="space-y-2">
            <h3 className="text-2xl font-display font-bold text-zinc-900">Discover Your Style Gaps</h3>
            <p className="text-zinc-500 max-w-md mx-auto">
              Our AI will analyze your current collection to identify missing pieces that could elevate your overall fashion sense and versatility.
            </p>
          </div>
          <Button onClick={analyzeWardrobe} variant="secondary" className="px-10 py-4 rounded-2xl shadow-lg shadow-black/5 hover:scale-105 transition-transform">
            Start Analysis
          </Button>
        </div>
      )}
    </motion.div>
  );
}

// Add Item Modal Component
function AddItemModal({ onClose, user }: any) {
  const [sourceType, setSourceType] = useState<'single' | 'bulk'>('single');
  const [subSource, setSubSource] = useState<'gallery' | 'camera' | null>(null);
  const [imageUrl, setImageUrl] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [metadata, setMetadata] = useState<any>(null);
  const [bulkItems, setBulkItems] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({ current: 0, total: 0 });
  const [selectedFilter, setSelectedFilter] = useState('none');
  const [manualDetails, setManualDetails] = useState({
    name: '',
    material: '',
    brand: '',
    price: '',
    purchaseDate: ''
  });

  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const startCamera = async (mode: 'user' | 'environment' = facingMode) => {
    try {
      // Stop existing stream if any
      stopCamera();
      
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { facingMode: mode } 
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        setCameraActive(true);
        setFacingMode(mode);
        setSubSource('camera');
      }
    } catch (err) {
      console.error("Error accessing camera:", err);
      alert("Could not access camera. Please check permissions.");
    }
  };

  const toggleCamera = () => {
    const newMode = facingMode === 'user' ? 'environment' : 'user';
    startCamera(newMode);
  };

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(track => track.stop());
      videoRef.current.srcObject = null;
      setCameraActive(false);
    }
  };

  const capturePhoto = () => {
    if (videoRef.current && canvasRef.current) {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
        setImageUrl(dataUrl);
        stopCamera();
        // Auto-analyze after capture
        handleAnalyze(dataUrl);
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  const processFile = (file: File) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        
        // Max dimension 1200px
        const MAX_DIM = 1200;
        if (width > height) {
          if (width > MAX_DIM) {
            height *= MAX_DIM / width;
            width = MAX_DIM;
          }
        } else {
          if (height > MAX_DIM) {
            width *= MAX_DIM / height;
            height = MAX_DIM;
          }
        }
        
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        
        // Compress to 0.7 quality
        const compressedBase64 = canvas.toDataURL('image/jpeg', 0.7);
        setImageUrl(compressedBase64);
        handleAnalyze(compressedBase64);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      processFile(file);
    }
  };

  const handleAnalyze = async (specificImage?: string) => {
    const imageToAnalyze = specificImage || imageUrl;
    if (!imageToAnalyze) return;
    setAnalyzing(true);
    try {
      let dataToAnalyze = imageToAnalyze;
      
      // If it's a URL (not base64), fetch it and convert to base64
      if (imageToAnalyze.startsWith('http')) {
        try {
          const response = await fetch(imageToAnalyze);
          const blob = await response.blob();
          dataToAnalyze = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
            reader.readAsDataURL(blob);
          });
        } catch (fetchError) {
          console.error("Failed to fetch image URL for analysis", fetchError);
        }
      }

      if (sourceType === 'bulk') {
        const results = await analyzeBulkClothingImage(dataToAnalyze);
        setBulkItems(results);
      } else {
        const result = await analyzeClothingImage(dataToAnalyze);
        setMetadata(result);
      }
    } catch (error) {
      console.error("Analysis failed", error);
      alert("Failed to analyze image. Please try a different image.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleBulkSave = async () => {
    if (!imageUrl || bulkItems.length === 0) return;
    setSaving(true);
    setBulkProgress({ current: 0, total: bulkItems.length });
    
    try {
      const img = new Image();
      await new Promise((resolve) => {
        img.onload = resolve;
        img.src = imageUrl;
      });

      for (let i = 0; i < bulkItems.length; i++) {
        const item = bulkItems[i];
        setBulkProgress({ current: i + 1, total: bulkItems.length });

        const canvas = document.createElement('canvas');
        const { ymin, xmin, ymax, xmax } = item.boundingBox;
        
        // Normalized coordinates are 0-1000
        const x = (xmin / 1000) * img.width;
        const y = (ymin / 1000) * img.height;
        const w = ((xmax - xmin) / 1000) * img.width;
        const h = ((ymax - ymin) / 1000) * img.height;

        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
          const croppedUrl = canvas.toDataURL('image/jpeg', 0.8);

          await addDoc(collection(db, 'users', user.uid, 'wardrobe'), {
            ownerUid: user.uid,
            imageUrl: croppedUrl,
            category: item.category,
            color: item.color,
            season: item.season,
            occasion: item.occasion,
            tags: item.tags,
            name: item.name,
            price: 0, // Default for bulk
            createdAt: Timestamp.now()
          });
        }
      }
      onClose();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}/wardrobe`);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const handleSave = async () => {
    if (!imageUrl) return;
    setSaving(true);
    try {
      let finalImageUrl = imageUrl;

      // Apply filter if not 'none'
      if (selectedFilter !== 'none') {
        const img = new Image();
        await new Promise((resolve) => {
          img.onload = resolve;
          img.src = imageUrl;
        });

        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (selectedFilter === 'vintage') ctx.filter = 'sepia(0.5) contrast(1.2)';
          if (selectedFilter === 'bw') ctx.filter = 'grayscale(1)';
          if (selectedFilter === 'vivid') ctx.filter = 'saturate(1.5) contrast(1.1)';
          
          ctx.drawImage(img, 0, 0);
          finalImageUrl = canvas.toDataURL('image/jpeg', 0.8);
        }
      }

      const defaultMetadata = {
        category: 'accessory',
        color: 'neutral',
        season: 'all',
        occasion: 'casual',
        tags: []
      };

      await addDoc(collection(db, 'users', user.uid, 'wardrobe'), {
        ownerUid: user.uid,
        imageUrl: finalImageUrl,
        ...(metadata || defaultMetadata),
        ...manualDetails,
        price: parseFloat(manualDetails.price) || 0,
        createdAt: Timestamp.now()
      });
      onClose();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}/wardrobe`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-md">
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 20 }}
        className="bg-white rounded-[2.5rem] w-full max-w-4xl overflow-hidden shadow-2xl"
      >
        <div className="p-8 border-b border-zinc-50 flex items-center justify-between">
          <div className="space-y-1">
            <h3 className="text-2xl font-display font-bold">Add New Piece</h3>
            <p className="text-xs text-zinc-400 font-medium uppercase tracking-widest">Digitalize your collection</p>
          </div>
          <button onClick={onClose} className="p-2 text-zinc-300 hover:text-zinc-900 transition-colors">
            <XCircle size={28} />
          </button>
        </div>

        <div className="p-8 space-y-8 max-h-[70vh] overflow-y-auto custom-scrollbar">
          <div className="flex gap-2 p-1 bg-zinc-100 rounded-2xl w-fit">
            <button 
              onClick={() => { setSourceType('single'); setImageUrl(''); setMetadata(null); setBulkItems([]); stopCamera(); setSubSource(null); }}
              className={`flex items-center gap-2 px-6 py-2 rounded-xl text-xs font-bold transition-all ${sourceType === 'single' ? 'bg-white shadow-sm text-zinc-900' : 'text-zinc-400 hover:text-zinc-600'}`}
            >
              <Shirt size={14} /> Single Item
            </button>
            <button 
              onClick={() => { setSourceType('bulk'); setImageUrl(''); setMetadata(null); setBulkItems([]); stopCamera(); setSubSource(null); }}
              className={`flex items-center gap-2 px-6 py-2 rounded-xl text-xs font-bold transition-all ${sourceType === 'bulk' ? 'bg-white shadow-sm text-zinc-900' : 'text-zinc-400 hover:text-zinc-600'}`}
            >
              <LayoutDashboard size={14} /> Bulk Upload
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="space-y-4">
              <div 
                className={`aspect-[3/4] rounded-3xl overflow-hidden border border-zinc-100 bg-zinc-50 relative shadow-inner transition-all ${!imageUrl && !cameraActive ? 'cursor-pointer hover:bg-zinc-100 border-dashed border-2' : ''}`}
                onClick={() => !imageUrl && !cameraActive && fileInputRef.current?.click()}
                onDragOver={handleDragOver}
                onDrop={handleDrop}
              >
                {cameraActive ? (
                  <div className="absolute inset-0">
                    <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
                    <div className="absolute bottom-6 left-0 right-0 flex justify-center gap-4">
                      <button 
                        onClick={toggleCamera}
                        className="w-12 h-12 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center shadow-xl active:scale-95 transition-transform"
                      >
                        <FlipHorizontal size={20} />
                      </button>
                      <button 
                        onClick={capturePhoto}
                        className="w-16 h-16 rounded-full bg-white border-4 border-zinc-200 flex items-center justify-center shadow-xl active:scale-95 transition-transform"
                      >
                        <div className="w-12 h-12 rounded-full bg-zinc-900" />
                      </button>
                      <button 
                        onClick={stopCamera}
                        className="w-12 h-12 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center shadow-xl active:scale-95 transition-transform"
                      >
                        <X size={20} />
                      </button>
                    </div>
                  </div>
                ) : imageUrl ? (
                  <div className="relative w-full h-full">
                    <img 
                      src={imageUrl} 
                      alt="Preview" 
                      className="w-full h-full object-cover transition-all duration-300" 
                      style={{ 
                        filter: 
                          selectedFilter === 'vintage' ? 'sepia(0.5) contrast(1.2)' :
                          selectedFilter === 'bw' ? 'grayscale(1)' :
                          selectedFilter === 'vivid' ? 'saturate(1.5) contrast(1.1)' : 'none'
                      }}
                      referrerPolicy="no-referrer" 
                    />
                    <button 
                      onClick={() => { setImageUrl(''); setMetadata(null); setSelectedFilter('none'); setBulkItems([]); setSubSource(null); }}
                      className="absolute top-4 right-4 p-2 bg-black/50 backdrop-blur-md text-white rounded-full hover:bg-black/70 transition-colors"
                    >
                      <RefreshCw size={16} />
                    </button>
                  </div>
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-zinc-300 gap-6 p-8 text-center">
                    <div className="grid grid-cols-2 gap-4 w-full max-w-xs">
                      <button 
                        onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
                        className="flex flex-col items-center gap-3 p-6 bg-white rounded-2xl border border-zinc-100 shadow-sm hover:border-zinc-300 hover:text-zinc-900 transition-all group"
                      >
                        <div className="w-12 h-12 rounded-xl bg-zinc-50 flex items-center justify-center group-hover:bg-zinc-900 group-hover:text-white transition-colors">
                          <Upload size={24} />
                        </div>
                        <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Gallery</span>
                      </button>
                      <button 
                        onClick={(e) => { e.stopPropagation(); startCamera(); }}
                        className="flex flex-col items-center gap-3 p-6 bg-white rounded-2xl border border-zinc-100 shadow-sm hover:border-zinc-300 hover:text-zinc-900 transition-all group"
                      >
                        <div className="w-12 h-12 rounded-xl bg-zinc-50 flex items-center justify-center group-hover:bg-zinc-900 group-hover:text-white transition-colors">
                          <Camera size={24} />
                        </div>
                        <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Camera</span>
                      </button>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                        {sourceType === 'bulk' ? 'Upload Bulk Photo (10-15 items)' : 'Select source to add item'}
                      </p>
                      <p className="text-[8px] text-zinc-300 font-medium italic">Drag & drop also supported for gallery</p>
                    </div>
                    <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
                  </div>
                )}
                {analyzing && (
                  <div className="absolute inset-0 bg-black/40 backdrop-blur-md flex items-center justify-center">
                    <div className="bg-white px-6 py-3 rounded-2xl flex items-center gap-3 shadow-xl">
                      <Loader2 className="w-5 h-5 animate-spin text-zinc-900" />
                      <span className="text-sm font-bold uppercase tracking-widest">AI Analyzing...</span>
                    </div>
                  </div>
                )}
              </div>
              <canvas ref={canvasRef} className="hidden" />

              {imageUrl && !analyzing && (
                <div className="space-y-3">
                  <p className="text-[8px] font-bold uppercase tracking-widest text-zinc-400 ml-2">Apply Filter</p>
                  <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
                    {[
                      { id: 'none', name: 'None' },
                      { id: 'vintage', name: 'Vintage' },
                      { id: 'bw', name: 'B&W' },
                      { id: 'vivid', name: 'Vivid' }
                    ].map((f) => (
                      <button
                        key={f.id}
                        onClick={() => setSelectedFilter(f.id)}
                        className={`px-4 py-2 rounded-xl text-[10px] font-bold uppercase tracking-widest transition-all whitespace-nowrap border ${
                          selectedFilter === f.id 
                            ? 'bg-zinc-900 text-white border-zinc-900 shadow-md' 
                            : 'bg-white text-zinc-400 border-zinc-100 hover:border-zinc-200'
                        }`}
                      >
                        {f.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <Button 
                onClick={() => handleAnalyze(imageUrl)} 
                loading={analyzing} 
                disabled={!imageUrl || analyzing} 
                className="w-full py-4 text-sm"
              >
                {sourceType === 'bulk' 
                  ? (bulkItems.length > 0 ? 'Re-Analyze Bulk Photo' : 'Analyze Bulk Photo')
                  : (metadata ? 'Re-Analyze Image' : 'Analyze with AI')}
              </Button>
            </div>

            <div className="space-y-8">
              {sourceType === 'bulk' ? (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold uppercase tracking-widest text-zinc-500">Detected Items ({bulkItems.length})</p>
                    {bulkItems.length > 0 && (
                      <span className="text-[10px] font-bold text-green-500 uppercase tracking-widest">AI Ready</span>
                    )}
                  </div>
                  
                  {bulkItems.length > 0 ? (
                    <div className="grid grid-cols-2 gap-4">
                      {bulkItems.map((item, idx) => (
                        <motion.div 
                          key={idx}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: idx * 0.05 }}
                          className="p-4 bg-zinc-50 rounded-2xl border border-zinc-100 space-y-2"
                        >
                          <p className="text-[10px] font-bold text-zinc-900 truncate">{item.name}</p>
                          <div className="flex items-center justify-between">
                            <span className="px-2 py-0.5 bg-white rounded-lg text-[8px] font-bold border border-zinc-100 uppercase text-zinc-400">
                              {item.category}
                            </span>
                            <span className="text-[8px] font-bold text-zinc-300">#{idx + 1}</span>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center border-2 border-dashed border-zinc-100 rounded-3xl p-12 text-center space-y-4">
                      <div className="w-12 h-12 bg-zinc-50 rounded-2xl flex items-center justify-center text-zinc-200">
                        <LayoutDashboard size={24} />
                      </div>
                      <p className="text-sm text-zinc-400 font-medium max-w-[200px]">
                        Upload a photo with multiple clothes. AI will automatically separate and categorize each one.
                      </p>
                    </div>
                  )}

                  {bulkItems.length > 0 && (
                    <div className="pt-4">
                      <Button 
                        onClick={handleBulkSave} 
                        loading={saving}
                        className="w-full py-4 rounded-2xl shadow-lg shadow-black/5"
                      >
                        {saving ? `Saving ${bulkProgress.current}/${bulkProgress.total}...` : `Add all ${bulkItems.length} items to Wardrobe`}
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div className="space-y-6">
                    <p className="text-xs font-bold uppercase tracking-widest text-zinc-500">AI Metadata</p>
                    {metadata ? (
                  <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="space-y-4"
                  >
                    <div className="grid grid-cols-2 gap-4">
                      <div className="p-4 bg-zinc-50 rounded-2xl border border-zinc-100">
                        <p className="text-[8px] font-bold uppercase tracking-widest text-zinc-400 mb-1">Category</p>
                        <p className="text-sm font-bold capitalize">{metadata.category}</p>
                      </div>
                      <div className="p-4 bg-zinc-50 rounded-2xl border border-zinc-100">
                        <p className="text-[8px] font-bold uppercase tracking-widest text-zinc-400 mb-1">Color</p>
                        <p className="text-sm font-bold capitalize">{metadata.color}</p>
                      </div>
                      <div className="p-4 bg-zinc-50 rounded-2xl border border-zinc-100">
                        <p className="text-[8px] font-bold uppercase tracking-widest text-zinc-400 mb-1">Season</p>
                        <p className="text-sm font-bold capitalize">{metadata.season}</p>
                      </div>
                      <div className="p-4 bg-zinc-50 rounded-2xl border border-zinc-100">
                        <p className="text-[8px] font-bold uppercase tracking-widest text-zinc-400 mb-1">Occasion</p>
                        <p className="text-sm font-bold capitalize">{metadata.occasion}</p>
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  <div className="flex items-center justify-center border-2 border-dashed border-zinc-100 rounded-3xl p-8">
                    <p className="text-center text-sm text-zinc-400 font-medium">AI will fill this information automatically after analysis.</p>
                  </div>
                )}
              </div>

              <div className="space-y-6">
                <p className="text-xs font-bold uppercase tracking-widest text-zinc-500">Manual Details</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2 md:col-span-2">
                    <label className="text-[8px] font-bold uppercase tracking-widest text-zinc-400 ml-2">Item Name (Optional)</label>
                    <input 
                      type="text" 
                      placeholder="e.g. My favorite blue shirt..." 
                      className="w-full px-4 py-3 bg-zinc-50 border border-zinc-100 rounded-xl focus:outline-none focus:ring-4 focus:ring-black/5 transition-all text-sm"
                      value={manualDetails.name}
                      onChange={(e) => setManualDetails({ ...manualDetails, name: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[8px] font-bold uppercase tracking-widest text-zinc-400 ml-2">Brand</label>
                    <input 
                      type="text" 
                      placeholder="e.g. Nike, Zara..." 
                      className="w-full px-4 py-3 bg-zinc-50 border border-zinc-100 rounded-xl focus:outline-none focus:ring-4 focus:ring-black/5 transition-all text-sm"
                      value={manualDetails.brand}
                      onChange={(e) => setManualDetails({ ...manualDetails, brand: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[8px] font-bold uppercase tracking-widest text-zinc-400 ml-2">Material</label>
                    <input 
                      type="text" 
                      placeholder="e.g. Cotton, Wool..." 
                      className="w-full px-4 py-3 bg-zinc-50 border border-zinc-100 rounded-xl focus:outline-none focus:ring-4 focus:ring-black/5 transition-all text-sm"
                      value={manualDetails.material}
                      onChange={(e) => setManualDetails({ ...manualDetails, material: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[8px] font-bold uppercase tracking-widest text-zinc-400 ml-2">Price ($)</label>
                    <input 
                      type="number" 
                      placeholder="e.g. 49.99" 
                      className="w-full px-4 py-3 bg-zinc-50 border border-zinc-100 rounded-xl focus:outline-none focus:ring-4 focus:ring-black/5 transition-all text-sm"
                      value={manualDetails.price}
                      onChange={(e) => setManualDetails({ ...manualDetails, price: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[8px] font-bold uppercase tracking-widest text-zinc-400 ml-2">Purchase Date</label>
                    <input 
                      type="date" 
                      className="w-full px-4 py-3 bg-zinc-50 border border-zinc-100 rounded-xl focus:outline-none focus:ring-4 focus:ring-black/5 transition-all text-sm"
                      value={manualDetails.purchaseDate}
                      onChange={(e) => setManualDetails({ ...manualDetails, purchaseDate: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              {metadata && (
                <div className="p-4 bg-zinc-50 rounded-2xl border border-zinc-100">
                  <p className="text-[8px] font-bold uppercase tracking-widest text-zinc-400 mb-1">Generated Tags</p>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {metadata.tags.map((t: string) => (
                      <span key={t} className="px-3 py-1 bg-white border border-zinc-200 rounded-lg text-[10px] font-bold text-zinc-500 uppercase tracking-wider">#{t}</span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>

    <div className="p-8 bg-zinc-50/50 border-t border-zinc-100 flex gap-4">
      <Button variant="secondary" onClick={onClose} className="flex-1 py-4 rounded-2xl">Discard</Button>
      <Button 
        variant="primary" 
        onClick={sourceType === 'bulk' ? handleBulkSave : handleSave} 
        loading={saving} 
        disabled={!imageUrl || (sourceType === 'bulk' && bulkItems.length === 0)} 
        className="flex-1 py-4 rounded-2xl"
      >
        {sourceType === 'bulk' 
          ? (saving ? `Saving ${bulkProgress.current}/${bulkProgress.total}...` : `Add all ${bulkItems.length} items`)
          : 'Add to Collection'}
      </Button>
    </div>
  </motion.div>
</div>
  );
}
