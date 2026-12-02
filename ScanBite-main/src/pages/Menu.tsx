import React, { useState, useEffect } from 'react';
import { 
  Search, 
  Coffee, 
  Milk, 
  Utensils, 
  Sparkles, 
  ShoppingCart, 
  Users, 
  Plus, 
  Minus, 
  Heart, 
  Bot, 
  UserPlus, 
  Trash2, 
  Check, 
  ArrowRight,
  ChevronRight,
  ChefHat,
  Database,
  Radio,
  Bell,
  Sliders,
  X,
  Lock,
  Clock
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { MenuItem, CartItem } from '../types';
import { MENU_ITEMS } from '../data';
import Aisommelier from '../components/Aisommelier';
import WelcomeAnimation from '../components/WelcomeAnimation';
import { supabase } from '../supabaseClient';
import { getSessionCustomerName, getSessionTableNumber, normalizeTableNumber, setSessionCustomerName, setSessionTableNumber } from '../utils/tableSession';

interface MenuProps {
  onNavigate: (page: string) => void;
  cart: CartItem[];
  setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
}

export default function Menu({ onNavigate, cart, setCart }: MenuProps) {
  const formatPrice = (price: number) => {
    const currency = localStorage.getItem('scanbite_currency_symbol') || 'IDR';
    if (currency === 'JPY') {
      return `¥${price.toLocaleString('en-US')}`;
    } else if (currency === 'USD') {
      return `$${price.toLocaleString('en-US')}`;
    } else if (currency === 'SGD') {
      return `S$${price.toLocaleString('en-US')}`;
    } else if (currency === 'AUD') {
      return `A$${price.toLocaleString('en-US')}`;
    } else {
      return `Rp ${price.toLocaleString('id-ID')}`;
    }
  };

  // Page states
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [customerName, setCustomerName] = useState(() => getSessionCustomerName());
  const [tableNumber, setTableNumber] = useState(() => getSessionTableNumber());
  const [showAiChef, setShowAiChef] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);

  // Anti-collision session tracking states
  const [showOccupiedModal, setShowOccupiedModal] = useState(false);
  const [occupiedSessionId, setOccupiedSessionId] = useState('');
  const [showClearCartConfirm, setShowClearCartConfirm] = useState(false);

  // Supabase menu list integration
  const [menuList, setMenuList] = useState<MenuItem[]>(MENU_ITEMS);
  const [loadingMenus, setLoadingMenus] = useState(false);
  const [isLiveDatabase, setIsLiveDatabase] = useState(false);

  const collectiveCartUser = 'Meja';
  const [showSimulator, setShowSimulator] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);
  const [activeTab, setActiveTab] = useState<'menu' | 'cart'>('menu');
  const [elapsedTime, setElapsedTime] = useState('00:00');
  const [showWelcome, setShowWelcome] = useState(!localStorage.getItem('scanbite_welcomed'));
  
  // Timer for elapsed session
  useEffect(() => {
    const startTime = parseInt(localStorage.getItem('scanbite_session_start_time') || Date.now().toString());
    const interval = setInterval(() => {
        const delta = Date.now() - startTime;
        const minutes = Math.floor(delta / 60000).toString().padStart(2, '0');
        const seconds = Math.floor((delta % 60000) / 1000).toString().padStart(2, '0');
        setElapsedTime(`${minutes}:${seconds}`);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Admin Hidden gesture states
  const [adminClicks, setAdminClicks] = useState<number>(0);
  const [lastClickTime, setLastClickTime] = useState<number>(0);
  const [showAdminPinModal, setShowAdminPinModal] = useState(false);
  const [adminPinInput, setAdminPinInput] = useState('');
  const [adminPinError, setAdminPinError] = useState<string | null>(null);
  
  // Broadcast logs / mini live feed
  const [liveActivityFeed, setLiveActivityFeed] = useState<string[]>([]);

  // Real-time order status tracking
  const [activeOrder, setActiveOrder] = useState<any>(null);

  const fetchActiveTableOrder = async () => {
    if (!supabase || !tableNumber) return;
    try {
      const cleanNum = tableNumber.replace('Meja ', '').trim();
      const { data, error } = await supabase
        .from('sb_orders')
        .select('*')
        .or(`table_number.eq."Meja ${cleanNum}",table_number.eq."${cleanNum}"`)
        .in('status', ['pending', 'preparing', 'ready'])
        .order('created_at', { ascending: false })
        .limit(1);
      if (error) {
        console.error("fetchActiveTableOrder SELECT query FAILED:", error.message, error);
      }

      if (!error && data && data.length > 0) {
        setActiveOrder(data[0]);
      } else {
        // Fallback: read from local scanbite_orders cache for offline scenarios
        const localSaved = localStorage.getItem('scanbite_orders');
        if (localSaved) {
          const list = JSON.parse(localSaved);
          const actives = list.filter((o: any) => {
            const isMatchTable = o.table_number?.toString().replace('Meja ', '').trim() === cleanNum;
            return isMatchTable && ['pending', 'preparing', 'ready'].includes(o.status);
          });
          if (actives.length > 0) {
            setActiveOrder(actives[actives.length - 1]);
            return;
          }
        }
        setActiveOrder(null);
      }
    } catch (err) {
      console.warn('Error fetching active table order for client side:', err);
    }
  };

  useEffect(() => {
    fetchActiveTableOrder();

    if (!supabase || !tableNumber) return;

    const ordersSubscription = supabase.channel('client-orders-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sb_orders' }, () => {
        fetchActiveTableOrder();
      })
      .on('broadcast', { event: 'order_updated' }, () => {
        console.log("⚡ [BROADCAST ALERT] Instan update status pesanan terdeteksi!");
        fetchActiveTableOrder();
      })
      .subscribe();

    return () => {
      if (supabase) {
        supabase.removeChannel(ordersSubscription);
      }
    };
  }, [tableNumber]);

  // Trigger toast banner helper
  const triggerNotification = (text: string) => {
    setNotification(text);
    setLiveActivityFeed(prev => [text, ...prev.slice(0, 4)]);
    setTimeout(() => {
      setNotification((curr) => curr === text ? null : curr);
    }, 4500);
  };

  const normalizeTableCode = (value: any) => {
    const cleaned = (value || '').toString().replace('Meja ', '').trim();
    return cleaned ? cleaned.padStart(2, '0') : '';
  };

  const isCurrentTableRow = (row: any, cleanNum: string) => {
    return [
      row?.table_number,
      row?.nomor_meja,
      row?.nomor_meja_id,
      row?.id
    ].some((value) => normalizeTableCode(value) === cleanNum);
  };

  const clearCustomerTableSession = () => {
    sessionStorage.removeItem('scanbite_customer_name');
    sessionStorage.removeItem('scanbite_table');
    sessionStorage.removeItem('scanbite_session_id');
    sessionStorage.removeItem('scanbite_cart');
    sessionStorage.removeItem('scanbite_checkout_completed');
    sessionStorage.removeItem('scanbite_completed_order_details');
    sessionStorage.removeItem('scanbite_last_order_id');
    localStorage.removeItem('scanbite_cart');
    localStorage.removeItem('scanbite_checkout_completed');
    localStorage.removeItem('scanbite_completed_order_details');
    localStorage.removeItem('scanbite_last_order_id');
    setCart([]);
    setActiveOrder(null);
    setCustomerName('');
    setTableNumber('');
    onNavigate('home');
  };

  useEffect(() => {
    if (!supabase || !tableNumber) return;

    const cleanNum = normalizeTableCode(tableNumber);
    if (!cleanNum) return;

    const tableClearChannel = supabase.channel(`customer-table-clear-menu-${cleanNum}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'sb_tables' }, (payload: any) => {
        const updatedRow = payload.new || {};
        const nextStatus = (updatedRow.status || '').toString().trim().toUpperCase();
        if (nextStatus === 'KOSONG' && isCurrentTableRow(updatedRow, cleanNum)) {
          supabase.removeChannel(tableClearChannel);
          clearCustomerTableSession();
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(tableClearChannel);
    };
  }, [tableNumber, onNavigate, setCart]);

  // Load client parameters on startup
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const queryTable = normalizeTableNumber(params.get('table'));
    const queryTenant = params.get('tenant');
    
    if (queryTable) {
      setTableNumber(queryTable);
      setSessionTableNumber(queryTable);
    }
    if (queryTenant) {
      localStorage.setItem('current_tenant', queryTenant);
    }

    const savedName = getSessionCustomerName();
    const savedTable = getSessionTableNumber();
    if (savedName) setCustomerName(savedName);
    if (!queryTable && savedTable) setTableNumber(savedTable);
  }, []);

  // Check table occupied sessions to prevent customer data mix-up
  // Check table occupied sessions to prevent customer data mix-up
  const checkTableSession = async () => {
    if (!tableNumber) return;
    
    const cleanNum = tableNumber.replace('Meja ', '').trim().padStart(2, '0');
    
    if (supabase) {
      try {
        // 1. Cek status meja di sb_tables terlebih dahulu
        const { data: tableData, error: tableError } = await supabase
          .from('sb_tables')
          .select('*')
          .or(`table_number.eq."Meja ${cleanNum}",table_number.eq."${cleanNum}"`)
          .maybeSingle();

        if (tableError) {
          console.warn('checkTableSession sb_tables lookup failed:', tableError.message);
        }

        if (!tableData || tableData.status === 'KOSONG') {
          await supabase
            .from('sb_tables')
            .update({ 
              status: 'TERISI',
              session_id: null,
              nama_pelanggan: customerName || 'Pelanggan Meja'
            })
            .or(`table_number.eq."Meja ${cleanNum}",table_number.eq."${cleanNum}"`);
        }
      } catch (err) {
        handleLocalSessionCheck();
      }
    } else {
      handleLocalSessionCheck();
    }
  };

  const handleLocalSessionCheck = () => {};

  const handleConfirmNewCustomer = async () => {
    setCart([]);
    setShowOccupiedModal(false);
    triggerNotification('🧹 Keranjang dikosongkan! Selamat datang di sesi pemesanan baru.');
  };

  const handleConfirmSameSession = async () => {
    if (occupiedSessionId) {
      localStorage.setItem('scanbite_last_order_id', occupiedSessionId);

      // 4. Pastikan data order_id dari sesi yang sudah ada diambil dan menu itemnya di-restorasi ke cart
      if (supabase) {
        try {
          const { data: activeOrder, error } = await supabase
            .from('sb_orders')
            .select('*')
            .eq('id', occupiedSessionId)
            .neq('status', 'completed')
            .neq('status', 'paid')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (error) {
            console.error("handleConfirmSameSession fetch order from sb_orders FAILED:", error.message, error);
          }

          if (!error && activeOrder) {
            const items = activeOrder.order_items || [];
            if (items.length > 0) {
              const mappedCartItems: CartItem[] = items.map((it: any) => {
                const matchMenu = (menuList || MENU_ITEMS).find(
                  m => m.name.toLowerCase() === (it.item_name || it.name || '').toLowerCase()
                );
                return {
                  menuItemId: matchMenu?.id || `m${Math.floor(Math.random() * 10)}`,
                  user: collectiveCartUser,
                  quantity: Number(it.quantity) || 1
                };
              });

              setCart(mappedCartItems);
              localStorage.setItem('scanbite_cart', JSON.stringify(mappedCartItems));
            }
          }
        } catch (err: any) {
          console.warn('Gagal mensinkronisasikan item order lama:', err.message);
        }

        // Tuntut siaran langsung (instant broadcast) ke sirkuit realtime agar host menyadari kehadiran penyusup yang sah
        try {
          const cleanNum = tableNumber.replace('Meja ', '').trim().padStart(2, '0');
          const channel = supabase.channel(`table-${cleanNum}`);
          channel.send({
            type: 'broadcast',
            event: 'mate_joined',
            payload: { user: customerName }
          });
        } catch (broadcastErr) {
          console.warn('Failed to dispatch instant roommate join broadcast:', broadcastErr);
        }
      }
    }
    setShowOccupiedModal(false);
    triggerNotification('👥 Bergabung dengan sesi pesanan aktif meja.');
  };

  const handleResetCustomerSession = () => {
    // 🧼 Bersihkan semua sampah data meja dan nama pelanggan yang tersangkut
    localStorage.removeItem('customer_name');
    localStorage.removeItem('customer_table');
    localStorage.removeItem('nomor_meja');
    localStorage.removeItem('table_id');
    sessionStorage.removeItem('scanbite_customer_name');
    sessionStorage.removeItem('scanbite_table');
    sessionStorage.removeItem('scanbite_session_id');
    localStorage.removeItem('scanbite_orders');
    localStorage.removeItem('scanbite_tables');
    
    sessionStorage.clear();
    
    // 🔄 Reset state ke kondisi awal (sesuaikan dengan nama state login/view di file ini)
    setCustomerName('');
    setTableNumber('');
    setCart([]);
    
    if (typeof onNavigate === 'function') {
      onNavigate('menu');
    }
    
    // 🚀 Paksa stay di rute menu dengan session kosong untuk form input
    window.location.href = window.location.origin + '/menu';
  };

  // Pull settings regarding the current branding (merchant logo, cafe name)
  useEffect(() => {
    const fetchBrandingInMenu = async () => {
      if (!supabase) return;
      try {
        const activeTenant = localStorage.getItem('current_tenant') || 'scanbite_live';
        const { data } = await supabase
          .from('sb_settings')
          .select('*')
          .eq('kode_tenant', activeTenant)
          .maybeSingle();

        if (data) {
          if (data.cafe_name) {
            localStorage.setItem('scanbite_cafe_name', data.cafe_name);
          }
          if (data.logo_url) {
            localStorage.setItem('scanbite_merchant_logo', data.logo_url);
          }
        }
      } catch (err) {
        console.warn('Failed to load branding inside menu list:', err);
      }
    };
    fetchBrandingInMenu();
  }, []);

  useEffect(() => {
    checkTableSession();
  }, [tableNumber]);

  // Fetch from Supabase Table menus / menu_items with fallback data.ts
  useEffect(() => {
    async function fetchMenus() {
      if (!supabase) {
        console.log('Supabase credentials missing. Utilizing highly offline resilient MENU_ITEMS');
        return;
      }
      setLoadingMenus(true);
      try {
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Koneksi Supabase timeout setelah 5000ms')), 5000)
        );

        let data: any[] | null = null;
        let error: any = null;

        try {
          const queryPromise = supabase
            .from('sb_menus')
            .select('*');
          
          const response = await Promise.race([queryPromise, timeoutPromise]) as any;
          data = response.data;
          error = response.error;
        } catch (raceErr) {
          console.warn('First query timed out or failed:', raceErr);
          error = raceErr;
        }

        if (error || !data) {
          try {
            // Fallback table name setup with timeout too
            const fallbackPromise = supabase
              .from('menu_items')
              .select('*');
            
            const fallbackResponse = await Promise.race([fallbackPromise, timeoutPromise]) as any;
            if (fallbackResponse && !fallbackResponse.error && fallbackResponse.data) {
              data = fallbackResponse.data;
              error = null;
            } else {
              throw error || fallbackResponse.error || new Error('No data found');
            }
          } catch (raceErrFallback) {
            console.warn('Fallback query also timed out or failed:', raceErrFallback);
            throw error || raceErrFallback;
          }
        }

        if (data && data.length > 0) {
          // Dynamic client-side filtering for is_available, tersedia, etc. to prevent PostgreSQL missing column exceptions
          const filteredData = data.filter((item: any) => {
            const isAvail = item.is_available ?? item.isAvailable ?? item.tersedia ?? item.status_aktif ?? true;
            return isAvail === true || isAvail === 'true' || isAvail === 1 || isAvail === 'tersedia' || isAvail === 'Tersedia' || isAvail === 'aktif';
          });

          const mapped: MenuItem[] = filteredData.map((item: any) => ({
            id: item.id?.toString() || '',
            name: item.name || '',
            description: item.description || '',
            price: Number(item.price) || 0,
            category: item.category || 'coffee',
            image: item.image_url || item.image || 'https://images.unsplash.com/photo-1541167760496-1628856ab772?auto=format&fit=crop&w=600&q=80',
            rating: Number(item.rating) || 4.8,
            isPopular: item.is_popular || item.isPopular || false
          }));
          setMenuList(mapped);
          setIsLiveDatabase(true);
          triggerNotification('🟢 Terhubung ke database menu langsung di Supabase cloud!');
        }
      } catch (err: any) {
        console.warn('Fallback to local dataset as direct Supabase menu fetching failed:', err.message);
      } finally {
        setLoadingMenus(false);
      }
    }
    fetchMenus();
  }, []);

  // Configure Supabase Real-Time Broadcast Channel based on tableNumber
  useEffect(() => {
    if (!supabase || !tableNumber) return;

    const cleanNum = tableNumber.replace('Meja ', '').trim().padStart(2, '0');
    const roomChannelName = `table-${cleanNum}`;

    // Connect to room channel according to restaurant table code
    const channel = supabase.channel(roomChannelName, {
      config: {
        broadcast: { self: false }
      }
    });

    channel
      .on('broadcast', { event: 'item_added' }, (payload: any) => {
        const { itemName, itemId } = payload.payload;
        
        triggerNotification(`⚡ "${itemName}" ditambahkan ke keranjang meja.`);
        
        // Append item to the single collective table cart.
        setCart((prevCart) => {
          const existing = prevCart.find(
            (ci) => ci.menuItemId === itemId
          );
          if (existing) {
            return prevCart.map((ci) => 
              ci.menuItemId === itemId
                ? { ...ci, quantity: ci.quantity + 1 }
                : ci
            );
          }
          return [...prevCart, { menuItemId: itemId, user: collectiveCartUser, quantity: 1 }];
        });
      })
      .on('broadcast', { event: 'mate_joined' }, (payload: any) => {
        const { user } = payload.payload;
        triggerNotification(`👥 ${user} telah memindai QR & bergabung di Meja ${cleanNum}!`);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          // Announce entry
          channel.send({
            type: 'broadcast',
            event: 'mate_joined',
            payload: { user: customerName }
          });
        }
      });

    return () => {
      channel.unsubscribe();
    };
  }, [tableNumber, customerName]);

  // Handle Add Item to Cart
  const handleAddToCart = (item: MenuItem) => {
    setCart((prevCart) => {
      const existing = prevCart.find(
        (ci) => ci.menuItemId === item.id
      );
      if (existing) {
        return prevCart.map((ci) => 
          ci.menuItemId === item.id
            ? { ...ci, quantity: ci.quantity + 1 }
            : ci
        );
      }
      return [...prevCart, { menuItemId: item.id, user: collectiveCartUser, quantity: 1 }];
    });

    // Send Broadcast to other diners if Supabase Channel is up
    if (supabase) {
      const cleanNum = tableNumber.replace('Meja ', '').trim().padStart(2, '0');
      const channel = supabase.channel(`table-${cleanNum}`);
      channel.send({
        type: 'broadcast',
        event: 'item_added',
        payload: { itemName: item.name, itemId: item.id }
      });
    }

    triggerNotification(`✓ "${item.name}" ditambahkan ke keranjang meja!`);
  };

  // Decrease item quantity
  const handleRemoveFromCart = (itemId: string) => {
    setCart((prevCart) => {
      const existing = prevCart.find(
        (ci) => ci.menuItemId === itemId
      );
      if (!existing) return prevCart;
      
      if (existing.quantity === 1) {
        return prevCart.filter((ci) => ci.menuItemId !== itemId);
      }
      return prevCart.map((ci) => 
        ci.menuItemId === itemId
          ? { ...ci, quantity: ci.quantity - 1 }
          : ci
      );
    });
  };

  // Estimate details
  const totalCartItems = cart.reduce((acc, item) => acc + item.quantity, 0);
  
  const getSubtotalPrice = () => {
    return cart.reduce((acc, item) => {
      const menu = menuList.find((m) => m.id === item.menuItemId);
      return acc + (menu ? menu.price * item.quantity : 0);
    }, 0);
  };

  const handleSimulateRoommateOrder = () => {
    const randomMenu = menuList[Math.floor(Math.random() * menuList.length)];
    handleAddToCart(randomMenu);
  };

  // Handle 5-click hidden gesture on Table number component
  const handleTableClick = () => {
    const now = Date.now();
    if (now - lastClickTime > 2000) {
      setAdminClicks(1);
    } else {
      const nextClicks = adminClicks + 1;
      setAdminClicks(nextClicks);
      if (nextClicks === 5) {
        setAdminClicks(0);
        setShowAdminPinModal(true);
        setAdminPinError(null);
        setAdminPinInput('');
      }
    }
    setLastClickTime(now);
  };

  const handleAdminPinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const currentAdminPin = localStorage.getItem('scanbite_admin_pin') || '1234';
    if (adminPinInput === currentAdminPin) {
      localStorage.setItem('scanbite_admin_verified', 'true');
      setShowAdminPinModal(false);
      setAdminPinInput('');
      onNavigate('admin');
    } else {
      setAdminPinError('Kode PIN salah. Silakan coba lagi.');
      setAdminPinInput('');
    }
  };

  // Tailwind tabs mapping specs: "Semua", "Makanan", "Minuman", "Snack"
  const FILTER_TABS = [
    { id: 'all', label: 'Semua', icon: Sparkles },
    { id: 'makanan', label: 'Makanan', icon: Utensils },
    { id: 'minuman', label: 'Minuman', icon: Coffee },
    { id: 'snack', label: 'Snack', icon: Milk },
  ];

  // Specific categorisation parser
  const getFilteredItems = () => {
    return menuList.filter((item) => {
      // 1. Search filter
      const matchesSearch = item.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                            item.description.toLowerCase().includes(searchQuery.toLowerCase());
      
      if (!matchesSearch) return false;

      // 2. Category matching: "makanan" -> "food", "minuman" -> "coffee"/"non-coffee", "snack" -> "dessert"
      if (selectedCategory === 'all') return true;
      if (selectedCategory === 'makanan') return item.category === 'food';
      if (selectedCategory === 'minuman') return item.category === 'coffee' || item.category === 'non-coffee';
      if (selectedCategory === 'snack') return item.category === 'dessert';
      
      return true;
    });
  };

  const filteredItems = getFilteredItems();

  const renderCatalogSelector = () => {
    return (
      <div className="space-y-4">
        <div className="space-y-4 bg-white border border-[#DCE3DC] rounded-3xl p-4.5 shadow-xs">
          {/* Search */}
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-[#93A69E] pointer-events-none font-sans">
              <Search className="w-4 h-4" />
            </span>
            <input
              type="text"
              placeholder="Cari menu nikmat (contoh: Kopi, Wagyu, Croissant)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-3 bg-[#F3F5F0] border border-[#DCE3DC] rounded-2xl text-xs font-medium placeholder-[#93A69E] text-[#18352B] focus:outline-none focus:ring-1 focus:ring-[#1F4E3D] transition-all"
            />
          </div>

          {/* Slider Categories */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            {FILTER_TABS.map((tab) => {
              const IconComponent = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setSelectedCategory(tab.id)}
                  type="button"
                  className={`py-2 px-4 rounded-xl text-xs font-black flex items-center gap-2 shrink-0 transition-all cursor-pointer ${
                    selectedCategory === tab.id
                      ? 'bg-[#1F4E3D] text-[#FAF8F3] shadow-sm shadow-[#1F4E3D]/20'
                      : 'bg-white text-[#3F554D] border border-[#DCE3DC] hover:bg-[#F3F5F0]'
                  }`}
                >
                  <IconComponent className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Menu Items Grid */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black text-[#152822] uppercase tracking-wider flex items-center gap-1.5 font-mono">
              <ChefHat className="w-4 h-4 text-[#1F4E3D]" />
              <span>Pilihan Hidangan Kafe</span>
            </h3>
            <span className="text-[11px] text-[#748A81] font-extrabold">{filteredItems.length} Pilihan aktif</span>
          </div>

          {loadingMenus ? (
            <div className="bg-white border border-[#E6EBE4] rounded-3xl p-10 text-center text-[#748A81]">
              <div className="w-5 h-5 border-2 border-[#1F4E3D] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-xs font-bold font-sans">Menghubungkan ke database...</p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="bg-white border border-[#E6EBE4] rounded-3xl p-12 text-center text-[#748A81]">
              <p className="text-xs font-bold text-[#3F554D]">Pencarian hidangan Anda tidak ditemukan.</p>
              <button 
                onClick={() => { setSearchQuery(''); setSelectedCategory('all'); }} 
                type="button"
                className="text-xs text-[#1F4E3D] font-black underline mt-2 cursor-pointer"
              >
                Reset Pilihan
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {filteredItems.map((item) => (
                <div 
                  key={item.id}
                  className="bg-white rounded-3xl border border-[#EBF1EC] overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
                >
                  {/* Upper photo */}
                  <div className="relative aspect-[16/10] bg-gray-100 overflow-hidden">
                    <img 
                      src={item.image} 
                      alt={item.name} 
                      className="w-full h-full object-cover select-none"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.src = 'https://images.unsplash.com/photo-1541167760496-1628856ab772?auto=format&fit=crop&w=600&q=80';
                      }}
                    />
                    
                    {item.isPopular && (
                      <span className="absolute top-2 left-2 bg-[#C98A4B] text-white text-[8px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full shadow-sm flex items-center gap-1 font-sans">
                        <Sparkles className="w-3 h-3 fill-white text-white" /> POPULAR
                      </span>
                    )}

                    <span className="absolute bottom-2 right-2 bg-white/95 backdrop-blur-xs text-[#1F4E3D] text-[11px] font-black px-2 py-0.5 rounded-lg shadow-xs font-mono">
                      {formatPrice(item.price)}
                    </span>
                  </div>

                  {/* Info & Add triggers */}
                  <div className="p-3.5 flex-1 flex flex-col justify-between">
                    <div>
                      <h4 className="font-extrabold text-[#152822] text-xs uppercase tracking-tight mb-1 truncate">{item.name}</h4>
                      <p className="text-[10px] text-[#597067] leading-relaxed line-clamp-2">{item.description}</p>
                    </div>

                    <div className="mt-3.5 pt-2.5 border-t border-[#F3F5F0] flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => handleAddToCart(item)}
                        className="px-2.5 py-1.5 bg-[#EBF1EC] text-[#1F4E3D] hover:bg-[#1F4E3D] hover:text-white rounded-lg text-[10.5px] font-black transition-all flex items-center gap-0.5 cursor-pointer shadow-3xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Pesan</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  if (!customerName || !tableNumber) {
    return (
      <div className="flex flex-col min-h-screen w-full bg-[#F4F1EA] text-[#18352B] font-sans antialiased overflow-y-auto px-4 py-8 relative">
        {/* Background Decorative Rings */}
        <div className="absolute top-[-100px] left-[-100px] w-64 h-64 rounded-full bg-[#EBF1EC] opacity-60 blur-3xl pointer-events-none" />
        <div className="absolute bottom-[-100px] right-[-100px] w-64 h-64 rounded-full bg-[#DCE3DC] opacity-50 blur-3xl pointer-events-none" />

        <div className="max-w-md mx-auto w-full bg-white/90 backdrop-blur-md rounded-3xl p-6 shadow-xl border border-white/60 mt-10 relative z-10">
          <div className="text-center mb-6">
            {localStorage.getItem('scanbite_merchant_logo') ? (
              <div className="inline-flex items-center justify-center p-0.5 bg-gradient-to-tr from-[#1F4E3D] to-amber-500 rounded-full mb-3 shadow-md hover:scale-105 transition-transform">
                <img 
                  src={localStorage.getItem('scanbite_merchant_logo') || ''} 
                  alt={localStorage.getItem('scanbite_cafe_name') || 'Merchant Logo'} 
                  className="w-16 h-16 rounded-full object-cover border-2 border-white"
                  referrerPolicy="no-referrer"
                />
              </div>
            ) : (
              <div className="inline-flex items-center justify-center p-3 bg-[#DCE7DF] rounded-2xl mb-3 text-[#1F4E3D] shadow-inner">
                <Coffee className="w-8 h-8 stroke-[1.5]" />
              </div>
            )}
            <h1 className="text-2xl font-black text-[#152822] tracking-tight">
              {localStorage.getItem('scanbite_cafe_name') || 'Sesi Pemesanan Baru'}
            </h1>
            <p className="text-xs text-[#597067] font-semibold mt-1 uppercase tracking-widest">
              Akses Menu Mandiri • {localStorage.getItem('scanbite_cafe_name') ? 'Pemesanan Baru' : 'ScanBite'}
            </p>
          </div>

          <form 
            onSubmit={(e) => {
              e.preventDefault();
              const nameInput = (e.currentTarget.elements.namedItem('custName') as HTMLInputElement).value.trim();
              
              // Resolve table from the select element, or hidden input, or the state
              const tblElement = e.currentTarget.elements.namedItem('tblNum') as HTMLInputElement | HTMLSelectElement;
              const tableInput = (tblElement ? tblElement.value.trim() : '') || tableNumber || '';
              
              if (!nameInput) {
                setSessionError('Silakan masukkan nama lengkap Anda.');
                return;
              }
              if (nameInput.length < 2) {
                setSessionError('Nama terlalu pendek, silakan masukkan minimal 2 karakter.');
                return;
              }
              if (!tableInput) {
                setSessionError('Silakan pilih nomor meja Anda.');
                return;
              }

              const normalizedTable = setSessionTableNumber(tableInput);
              setSessionCustomerName(nameInput);
              setCustomerName(nameInput);
              setTableNumber(normalizedTable);
              setSessionError(null);
              triggerNotification(`✨ Sesi aktif: Meja ${normalizedTable} - ${nameInput}`);
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-bold text-[#3F554D] uppercase tracking-wider mb-2">Nama Lengkap Anda</label>
              <input
                name="custName"
                type="text"
                required
                defaultValue={customerName}
                placeholder="Contoh: Budi Santoso"
                className="w-full px-4 py-3.5 bg-[#F3F5F0] border border-[#DCE3DC] rounded-2xl text-base font-medium placeholder-[#93A69E] text-[#152822] focus:outline-none focus:ring-2 focus:ring-[#1F4E3D] shadow-inner"
              />
            </div>

            {(() => {
              const hasUrlTable = typeof window !== 'undefined' && !!new URLSearchParams(window.location.search).get('table');
              if (hasUrlTable && tableNumber) {
                return (
                  <div className="bg-[#F3F5F0] border-2 border-dashed border-[#1F4E3D]/20 rounded-2xl p-4 flex items-center justify-between shadow-2xs select-none">
                    <div>
                      <span className="block text-[10px] font-bold text-[#1F4E3D]/80 uppercase tracking-widest leading-none">Nomor Meja Terdeteksi</span>
                      <span className="text-lg font-black text-[#152822] mt-1 block">Meja {tableNumber}</span>
                    </div>
                    <div className="inline-flex items-center gap-1.5 bg-[#1F4E3D]/10 text-[#1F4E3D] px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider font-mono">
                      <span>🔒 Locked (QR/URL)</span>
                    </div>
                    <input type="hidden" name="tblNum" value={tableNumber} />
                  </div>
                );
              }
              return (
                <div>
                  <label className="block text-xs font-bold text-[#3F554D] uppercase tracking-wider mb-2">Nomor Meja</label>
                  <select
                    name="tblNum"
                    required
                    defaultValue={tableNumber}
                    className="w-full px-4 py-3.5 bg-[#F3F5F0] border border-[#DCE3DC] rounded-2xl text-base font-medium text-[#152822] focus:outline-none focus:ring-2 focus:ring-[#1F4E3D] shadow-inner"
                  >
                    <option value="">-- Pilih Nomor Meja --</option>
                    {['01', '03', '05', '08', '12', '18'].map(num => (
                      <option key={num} value={num}>Meja {num}</option>
                    ))}
                  </select>
                </div>
              );
            })()}

            {sessionError && (
              <div className="text-xs font-bold text-red-600 bg-red-50 p-3 rounded-xl border border-red-100 animate-fadeIn">
                ⚠️ {sessionError}
              </div>
            )}

            <button
              type="submit"
              className="w-full bg-[#1F4E3D] hover:bg-[#163A2D] text-white py-4 px-6 rounded-2xl font-bold text-sm uppercase tracking-wide transition-all shadow-lg hover:scale-[1.01] cursor-pointer"
            >
              Lihat Menu & Mulai Pesanan
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen w-full bg-[#FAF8F3] text-[#18352B] font-sans antialiased overflow-hidden">
      
      <AnimatePresence>
        {showWelcome && <WelcomeAnimation onComplete={() => {setShowWelcome(false); localStorage.setItem('scanbite_welcomed', 'true');}} />}
      </AnimatePresence>
      
      {/* Toast Broadcast Popup Notification with Warm Bistro Accents */}
      {notification && (
        <div id="toast-realtime-badge" className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-full max-w-sm px-4 animate-fadeIn">
          <div className="bg-[#18352B] text-[#FAF8F3] text-xs font-bold px-4 py-3 rounded-2xl shadow-xl border border-[#1F4E3D]/20 flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-orange-400 animate-ping shrink-0" />
              <span>{notification}</span>
            </span>
            <span className="w-1.5 h-1.5 rounded-full bg-[#1F4E3D]" />
          </div>
        </div>
      )}

      {/* Styled Modern Bistro Navigation & Welcome Card */}
      <header className="bg-white border-b border-[#E6EBE4] sticky top-0 z-40 px-4 py-3 shadow-xs shrink-0">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          
          {/* Diner State Display with hidden click interaction feedback to trigger Admin PIN */}
          <div 
            onClick={handleTableClick}
            className="flex items-center gap-3 cursor-pointer select-none active:scale-95 hover:bg-[#F3F5F0]/60 pr-2 rounded-2xl transition-all" 
            id="meja-aktif-indicator"
            title="Sesi Pemesanan"
          >
            {localStorage.getItem('scanbite_merchant_logo') ? (
              <img 
                src={localStorage.getItem('scanbite_merchant_logo') || ''} 
                alt="Logo Merchant kustom"
                className="w-10 h-10 rounded-2xl object-cover border border-[#EBF1EC] shadow-3xs shrink-0 hover:scale-105 transition-transform"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-10 h-10 rounded-2xl bg-[#1F4E3D] text-white flex flex-col items-center justify-center shadow-xs shrink-0">
                <span className="text-[9px] font-bold uppercase tracking-tighter opacity-75">Meja</span>
                <span className="text-sm font-black -mt-1">{tableNumber}</span>
              </div>
            )}
            <div>
              <div className="flex items-center gap-1.5 ">
                <span className="text-[10px] uppercase font-bold text-[#1F4E3D] tracking-wider">
                  {localStorage.getItem('scanbite_merchant_logo') ? `Meja ${tableNumber}` : `Meja ${tableNumber}`}
                </span>
                <span className="flex items-center gap-0.5 text-[10px] font-bold text-[#748A81]">
                    <Clock className="w-3 h-3"/>
                    {elapsedTime}
                </span>
              </div>
              <h2 className="text-xs font-black text-[#18352B] leading-none mt-0.5">Dinikmati oleh: <span className="text-[#1F4E3D] font-bold underline select-all">{customerName}</span></h2>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={handleResetCustomerSession}
              type="button"
              className="flex items-center gap-1 py-1.5 px-2.5 rounded-xl bg-orange-50 hover:bg-orange-100 border border-orange-200 text-orange-850 font-black text-[10px] uppercase tracking-wider transition-all cursor-pointer shadow-3xs"
              title="Reset Sesi Pemesanan"
            >
              <span>Reset Sesi ❌</span>
            </button>

            <button
              onClick={() => setShowAiModal(true)}
              type="button"
              className="flex items-center gap-1.5 py-1.5 px-3 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-850 font-black text-[10px] uppercase tracking-wider transition-all cursor-pointer shadow-3xs"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
              <span>Asisten AI Aktif 🟢</span>
            </button>
          </div>
          
        </div>
      </header>

      {/* Database Connection Status Ribbon */}
      <div className="bg-[#EBF1EC]/45 px-4 py-1.5 border-b border-[#EBF1EC] shrink-0">
        <div className="max-w-7xl mx-auto flex items-center justify-between text-[11px] font-bold text-[#597067]">
          <span className="flex items-center gap-1">
            <Database className="w-3.5 h-3.5 text-[#1F4E3D]" />
            <span>Database: {isLiveDatabase ? 'Supabase cloud (Aktif)' : 'Lokal resilient (Sandbox)'}</span>
          </span>
          <span className="flex items-center gap-1">
            <Radio className="w-3 h-3 text-emerald-500 animate-pulse" />
            <span>QR Channel: table-{tableNumber}</span>
          </span>
        </div>
      </div>

      {/* Real-time Visual Order Progress Indicator (Syncs with Admin Updates) */}
      {activeOrder && (
        <div id="client-live-menu-order-tracker" className="mx-4 mt-3 bg-gradient-to-r from-[#18352B] to-[#152822] text-white rounded-2xl p-4 shadow-lg border border-[#1F4E3D]/40 relative overflow-hidden animate-slideUp shrink-0">
          <div className="absolute top-0 right-0 w-24 h-24 bg-[#1F4E3D]/15 rounded-full blur-2xl pointer-events-none" />
          
          <div className="flex items-center justify-between gap-3 border-b border-white/5 pb-2.5 mb-2.5">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-orange-500/20 text-orange-400 flex items-center justify-center border border-orange-500/20 shrink-0">
                <ChefHat className="w-3.5 h-3.5 animate-bounce" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-amber-500 font-extrabold uppercase tracking-widest">Status Pesanan Anda • Status Pesanan</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                </div>
                <p className="text-[9px] text-gray-400 font-mono">ID: #{activeOrder.id?.slice(0, 8)}...</p>
              </div>
            </div>
            
            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-md bg-[#1F4E3D] text-white font-sans tracking-wider">
              {activeOrder.status === 'pending' && 'Diterima • Pending'}
              {activeOrder.status === 'preparing' && 'Diproses • Preparing'}
              {activeOrder.status === 'ready' && 'Siap Saji • Ready'}
              {activeOrder.status === 'delivered' && 'Disajikan • Delivered'}
              {activeOrder.status === 'completed' && 'Selesai • Completed'}
            </span>
          </div>

          <div className="space-y-1.5 select-none text-[#FAF8F3]">
            <div className="relative w-full h-2 bg-white/10 rounded-full overflow-hidden border border-white/5">
              <div 
                className="absolute top-0 left-0 h-full bg-gradient-to-r from-orange-500 to-amber-300 transition-all duration-1000 ease-out"
                style={{ 
                  width: activeOrder.status === 'pending' ? '25%' : 
                         activeOrder.status === 'preparing' ? '55%' : 
                         activeOrder.status === 'ready' ? '80%' : '100%' 
                }}
              />
            </div>
            
            <div className="grid grid-cols-4 text-[9px] font-extrabold text-[#93A69E] leading-tight">
              <div className={`text-left ${activeOrder.status === 'pending' || activeOrder.status === 'preparing' || activeOrder.status === 'ready' || activeOrder.status === 'delivered' || activeOrder.status === 'completed' ? 'text-amber-500 font-black' : ''}`}>
                <span>Diterima</span>
                <span className="block text-[7.5px] text-gray-500 font-normal">Pending</span>
              </div>
              <div className={`text-center ${activeOrder.status === 'preparing' || activeOrder.status === 'ready' || activeOrder.status === 'delivered' || activeOrder.status === 'completed' ? 'text-amber-300 font-black' : ''}`}>
                <span>Dimasak</span>
                <span className="block text-[7.5px] text-gray-500 font-normal">Preparing</span>
              </div>
              <div className={`text-center ${activeOrder.status === 'ready' || activeOrder.status === 'delivered' || activeOrder.status === 'completed' ? 'text-amber-300 font-black' : ''}`}>
                <span>Siap Saji</span>
                <span className="block text-[7.5px] text-gray-500 font-normal">Ready!</span>
              </div>
              <div className={`text-right ${activeOrder.status === 'delivered' || activeOrder.status === 'completed' ? 'text-emerald-400 font-black animate-pulse' : ''}`}>
                <span>Diantar</span>
                <span className="block text-[7.5px] text-gray-500 font-normal">Delivered</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Premium Segmented Tab Selector for Mobile Viewport Isolation */}
      <div className="bg-white border-b border-[#EBF1EC] px-4 py-2 shrink-0">
        <div className="flex bg-[#F3F5F0] p-1 rounded-2xl border border-[#EBF1EC]">
          <button
            type="button"
            onClick={() => setActiveTab('menu')}
            className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeTab === 'menu'
                ? 'bg-[#1F4E3D] text-[#FAF8F3] shadow-sm'
                : 'text-[#3F554D] hover:bg-[#EBF1EC]/40'
            }`}
          >
            <ChefHat className="w-4 h-4" />
            <span>Pilihan Hidangan</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('cart')}
            className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer relative ${
              activeTab === 'cart'
                ? 'bg-[#1F4E3D] text-[#FAF8F3] shadow-sm'
                : 'text-[#3F554D] hover:bg-[#EBF1EC]/40'
            }`}
          >
            <ShoppingCart className="w-4 h-4" />
            <span>Keranjang & Meja</span>
            {totalCartItems > 0 && (
              <span className="absolute top-1.5 right-4 bg-orange-500 text-white border border-white text-[8px] font-black w-4.5 h-4.5 rounded-full flex items-center justify-center animate-bounce">
                {totalCartItems}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Main Container Layout */}
      <main className="flex-1 flex flex-col w-full overflow-hidden bg-[#FAF8F3]">
        {/* KOLOM KIRI: Hidangan (Renders Catalog) */}
        {activeTab === 'menu' && (
          <div className="w-full flex-1 flex flex-col h-full overflow-y-auto p-4 space-y-5 border-r border-[#EBF1EC] pb-28 animate-fadeIn text-left">
            {/* Catalog Selector */}
            {renderCatalogSelector()}
            
            {/* Column Branding Footer */}
            <div className="pt-6 mt-auto border-t border-[#EBF1EC]/60 text-center text-[10px] text-[#748A81]/90 font-sans shrink-0 animate-fadeIn">
              <p className="font-semibold">© 2026 {localStorage.getItem('scanbite_cafe_name') || 'ScanBite Bistro'}. All rights reserved.</p>
              <p className="opacity-75 mt-0.5 animate-pulse">Powered by RasyaTech | Vibe Modern • Digital Jukebox • Table Ordering</p>
            </div>
          </div>
        )}

        {/* KOLOM KANAN: Sesi dan Keranjang Meja */}
        {activeTab === 'cart' && (
          <div className="w-full flex-1 flex flex-col h-full overflow-y-auto p-4 space-y-5 pb-28 bg-[#F3F5F0] animate-fadeIn">
            
            {/* Section 2: Active collective table cart */}
            <div className="bg-white rounded-3xl p-5 border border-[#DCE3DC] shadow-xs">
              <div className="flex items-center justify-between mb-3.5">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-50 text-[#1F4E3D] flex items-center justify-center border border-[#EBF1EC]">
                    <ShoppingCart className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-black text-[#152822] text-xs uppercase tracking-wider">Keranjang Kolektif Meja {tableNumber}</h3>
                    <p className="text-[10px] text-emerald-600 font-extrabold flex items-center gap-1 leading-none mt-0.5 font-mono">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Satu pesanan untuk satu meja
                    </p>
                  </div>
                </div>
              </div>

              <p className="text-xs text-[#597067] leading-relaxed">
                Semua hidangan digabung dalam satu keranjang meja. Tidak ada pemisahan nama pelanggan atau sesi.
              </p>

              <div className="border border-amber-200/55 bg-amber-50/20 rounded-2xl p-2.5 mt-3.5 select-none text-left">
                <button
                  type="button"
                  onClick={() => setShowSimulator(!showSimulator)}
                  className="w-full flex items-center justify-between text-[10px] font-black text-[#1F4E3D] uppercase tracking-wider cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 font-sans">
                    <Sliders className="w-3.5 h-3.5 text-[#1F4E3D]" />
                    <span>Simulasi Tambah Item</span>
                  </span>
                  <span className="text-[9px] bg-white border border-amber-200/40 px-1.5 py-0.5 rounded-md leading-none font-mono font-black">
                    {showSimulator ? 'TUTUP ✕' : 'BUKA ⚙️'}
                  </span>
                </button>
                
                {showSimulator && (
                  <div className="mt-3.5 pt-3 border-t border-amber-200/40 space-y-3 animate-fadeIn">
                    <button
                      type="button"
                      onClick={handleSimulateRoommateOrder}
                      className="w-full bg-white hover:bg-[#F3F5F0] border border-dashed border-[#1F4E3D] text-[#1F4E3D] py-1.5 px-3 rounded-xl font-black text-[9.5px] flex items-center justify-center gap-1 transition-all uppercase tracking-wider shadow-3xs cursor-pointer font-sans"
                    >
                      <ShoppingCart className="w-3.5 h-3.5" />
                      <span>Tambah Item Acak ke Keranjang</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Section 3: Shared Sessional Cart List details with checkout trigger */}
            <div className="bg-[#EBF1EC]/40 border border-[#EBF1EC]/90 rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black text-[#1F4E3D] uppercase tracking-wider flex items-center gap-1.5 font-mono">
                  <ShoppingCart className="w-4 h-4" />
                  <span>Detail Keranjang Meja-{tableNumber}</span>
                </h4>
                <div className="flex items-center gap-2">
                  {cart.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowClearCartConfirm(true)}
                      className="text-[10px] text-rose-600 hover:text-rose-700 font-extrabold flex items-center gap-1 bg-rose-50 hover:bg-rose-105 px-2 py-0.5 rounded-lg transition-all cursor-pointer shadow-3xs"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Kosongkan</span>
                    </button>
                  )}
                  <span className="text-[10px] text-[#18352B] font-black bg-white border border-[#E6EBE4] px-2 py-0.5 rounded-md font-mono">
                    {totalCartItems} Item
                  </span>
                </div>
              </div>

              {cart.length === 0 ? (
                <p className="text-xs text-[#748A81] italic leading-relaxed">
                  Keranjang meja Anda kosong. Pilih hidangan legendaris di atas untuk diakumulasikan!
                </p>
              ) : (
                <div className="space-y-2 max-h-[180px] overflow-y-auto pr-1">
                  {cart.map((item, idx) => {
                    const menu = menuList.find((m) => m.id === item.menuItemId);
                    if (!menu) return null;
                    return (
                      <div key={idx} className="flex items-center justify-between text-xs py-1.5 border-b border-[#EBF1EC] last:border-b-0">
                        <div className="flex-1 min-w-0 pr-2">
                          <p className="font-black text-[#18352B] truncate">{menu.name}</p>
                          <p className="text-[9.5px] text-[#748A81] font-bold">Keranjang kolektif meja</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button 
                            onClick={() => handleRemoveFromCart(item.menuItemId)}
                            className="w-5 h-5 bg-[#EBF1EC] text-[#1F4E3D] hover:bg-[#1F4E3D] hover:text-white rounded-lg flex items-center justify-center font-black cursor-pointer"
                          >
                            -
                          </button>
                          <span className="font-black text-[#18352B] min-w-4 text-center font-mono">{item.quantity}</span>
                          <button 
                            onClick={() => handleAddToCart(menu)}
                            className="w-5 h-5 bg-[#EBF1EC] text-[#1F4E3D] hover:bg-[#1F4E3D] hover:text-white rounded-lg flex items-center justify-center font-black cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {cart.length > 0 && (
                <div className="pt-3.5 border-t border-[#DCE3DC] space-y-3">
                  <div className="flex items-center justify-between text-xs font-black text-[#18352B]">
                    <span>Total Tagihan Meja ({totalCartItems} Item)</span>
                    <span className="text-[#1F4E3D] text-sm font-mono font-black">{formatPrice(getSubtotalPrice())}</span>
                  </div>
                  
                  <button
                    type="button"
                    onClick={() => onNavigate('checkout')}
                    className="w-full bg-[#1F4E3D] hover:bg-[#163A2D] text-white py-3 px-4 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
                  >
                    <span>Review Tagihan & Lakukan Checkout</span>
                    <ArrowRight className="w-4 h-4 animate-pulse" />
                  </button>
                </div>
              )}
            </div>

            {/* Quick Active Live Log Feed */}
            {liveActivityFeed.length > 0 && (
              <div className="bg-white rounded-3xl p-4 border border-[#DCE3DC] text-left">
                <h4 className="text-[9px] font-black uppercase tracking-wider text-[#748A81] mb-2 flex items-center gap-1 font-mono">
                  <Bell className="w-3 h-3 text-amber-500 animate-bounce" />
                  <span>Live Feed Aktivitas Meja</span>
                </h4>
                <div className="space-y-1 max-h-[85px] overflow-y-auto">
                  {liveActivityFeed.map((feed, idx) => (
                    <p key={idx} className="text-[10px] text-[#3F554D] leading-snug truncate border-l-2 border-[#1F4E3D] pl-1.5 font-medium">
                      {feed}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {/* Column Branding Footer */}
            <div className="pt-6 mt-auto text-center text-[10px] text-[#748A81]/90 font-sans shrink-0 animate-fadeIn">
              <p className="font-semibold">© 2026 {localStorage.getItem('scanbite_cafe_name') || 'ScanBite Bistro'}. All rights reserved.</p>
              <p className="opacity-75 mt-0.5 animate-pulse">Powered by RasyaTech | Vibe Modern • Digital Jukebox • Table Ordering</p>
            </div>

          </div>
        )}
      </main>

      {/* Elegant Floating Cart Button conforming to specifications for mobile scroll access */}
      {cart.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-[#FAF8F3] via-[#FAF8F3]/95 to-transparent z-40 lg:hidden animate-slideUp">
          <div className="max-w-4xl mx-auto">
            <div 
              id="floating-checkout-cart"
              className="bg-gradient-to-r from-[#18352B] to-[#152822] text-white p-4 rounded-3xl shadow-2xl flex items-center justify-between gap-4 border border-[#1F4E3D]/20"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 bg-[#1F4E3D] rounded-2xl flex items-center justify-center relative shadow-md">
                  <ShoppingCart className="w-5.5 h-5.5 text-[#FAF8F3]" />
                  <span className="absolute -top-1.5 -right-1.5 bg-orange-500 border-2 border-[#18352B] text-white text-[9.5px] font-black w-5.5 h-5.5 rounded-full flex items-center justify-center">
                    {totalCartItems}
                  </span>
                </div>
                <div>
                  <p className="text-[8px] text-[#748A81] font-black uppercase tracking-wider leading-none">Subtotal Belanja</p>
                  <p className="text-sm font-black text-[#FAF8F3] mt-0.5 font-mono">{formatPrice(getSubtotalPrice())}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('checkout')}
                className="bg-[#1F4E3D] hover:bg-[#163A2D] text-white py-3 px-4 rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-1.5 group transition-all"
              >
                <span>Lihat Check</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CHAT ASISTEN AI SOMMELIER */}
      {showAiModal && (
        <div id="ai-chat-modal-overlay" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#18352B]/75 backdrop-blur-xs animate-fadeIn">
          <div className="w-full max-w-2xl bg-white rounded-3xl border border-[#EBF1EC] overflow-hidden shadow-2xl animate-scaleIn flex flex-col max-h-[85vh]">
            <div className="bg-[#1F4E3D] px-5 py-4 flex items-center justify-between text-[#FAF8F3] select-none shrink-0 font-sans">
              <div className="flex items-center gap-2">
                <Bot className="w-5 h-5 text-amber-300 animate-pulse" />
                <div>
                  <h3 className="font-black text-xs uppercase tracking-wider">Asisten AI Meja {tableNumber}</h3>
                  <p className="text-[10px] text-amber-100/80 font-medium">Teman Bersantap & Jukebox Joki Anda</p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setShowAiModal(false)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto bg-[#F3F5F0] p-2.5">
              <Aisommelier 
                onClose={() => setShowAiModal(false)} 
                activeMenu={menuList} 
                cart={cart}
                setCart={setCart}
                tableNumber={tableNumber}
                setTableNumber={setTableNumber}
                customerName={customerName}
                triggerNotification={triggerNotification}
              />
            </div>
          </div>
        </div>
      )}

      {/* MODAL CONFIRM KOSONGKAN KERANJANG */}
      {showClearCartConfirm && (
        <div id="clear-cart-confirm-overlay" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#18352B]/75 backdrop-blur-xs animate-fadeIn">
          <div className="w-full max-w-sm bg-white rounded-3xl border border-[#EBF1EC] p-6 space-y-5 shadow-2xl animate-scaleIn text-center">
            <div className="space-y-2">
              <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto border border-rose-100">
                <Trash2 className="w-6 h-6 animate-pulse" />
              </div>
              <h3 className="text-sm font-black text-rose-950 uppercase tracking-widest">Kosongkan Keranjang?</h3>
              <p className="text-xs text-[#597067] leading-relaxed">
                Apakah Anda yakin ingin menghapus semua item dari keranjang Anda? Tindakan ini tidak dapat dibatalkan.
              </p>
            </div>

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowClearCartConfirm(false)}
                className="flex-1 bg-gray-50 hover:bg-gray-100 text-[#3F554D] border border-gray-200 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setCart([]);
                  setShowClearCartConfirm(false);
                  triggerNotification('🧹 Keranjang berhasil dikosongkan!');
                }}
                className="flex-1 bg-rose-600 hover:bg-rose-700 text-white py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer shadow-xs"
              >
                Ya, Hapus Semua
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL VALIDASI ANTI-BENTROK DYNAMIC SESSION */}
      {showOccupiedModal && (
        <div id="session-anti-collision-popup" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#18352B]/75 backdrop-blur-xs animate-fadeIn">
          <div className="w-full max-w-md bg-white rounded-3xl border border-[#EBF1EC] p-6 space-y-5 shadow-2xl animate-scaleIn">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center mx-auto border border-amber-100">
                <Users className="w-6 h-6 animate-pulse" />
              </div>
              <h3 className="text-sm font-black text-[#152822] uppercase tracking-wider">Deteksi Meja Aktif</h3>
              <p className="text-xs text-[#597067] leading-relaxed">
                Sistem mendeteksi bahwa <span className="font-extrabold text-[#1F4E3D]">Meja {tableNumber}</span> saat ini masih digunakan oleh pelanggan aktif sebelumnya.
              </p>
            </div>

            <div className="bg-[#F3F5F0] border border-[#DCE3DC] rounded-2xl p-4 text-center space-y-1">
              <span className="text-[9px] text-gray-400 font-extrabold block uppercase tracking-wider">Pertanyaan Validasi</span>
              <p className="text-xs font-black text-[#18352B]">Apakah Anda pelanggan baru di meja ini?</p>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={handleConfirmSameSession}
                className="flex-1 bg-gray-50 hover:bg-gray-100 text-[#3F554D] border border-gray-200 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer"
              >
                Tidak, Gabung Sesi
              </button>
              <button
                type="button"
                onClick={handleConfirmNewCustomer}
                className="flex-1 bg-[#1F4E3D] hover:bg-[#163A2D] text-white py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer shadow-xs"
              >
                Ya, Pelanggan Baru
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PIN ADMIN TERSEMBUNYI (HIDDEN GESTURE TRIGGERED) */}
      {showAdminPinModal && (
        <div id="admin-pin-modal-overlay" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#18352B]/80 backdrop-blur-xs animate-fadeIn">
          <div className="w-full max-w-sm bg-white rounded-3xl border border-[#EBF1EC] p-6 space-y-5 shadow-2xl animate-scaleIn text-center">
            <div className="space-y-2">
              <div className="w-12 h-12 bg-[#EBF1EC] text-[#1F4E3D] rounded-2xl flex items-center justify-center mx-auto border border-[#DCE3DC]">
                <Lock className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-black text-[#152822] uppercase tracking-wider">Akses Operator Kafe</h3>
              <p className="text-[11px] text-[#597067] leading-relaxed">
                Silakan masukkan 4-digit Kode PIN Operator atau Kasir untuk mengakses dashboard.
              </p>
            </div>

            <form onSubmit={handleAdminPinSubmit} className="space-y-4">
              <input
                type="password"
                maxLength={4}
                value={adminPinInput}
                onChange={(e) => setAdminPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                autoFocus
                className="w-full text-center tracking-[1em] text-lg bg-[#F3F5F0] text-[#1F4E3D] font-black py-2.5 px-4 rounded-xl border border-[#DCE3DC] focus:outline-none focus:ring-1 focus:ring-[#1F4E3D] focus:border-transparent font-mono"
              />

              {adminPinError && (
                <p className="text-[10px] text-rose-600 font-extrabold tracking-wide mb-1">{adminPinError}</p>
              )}

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowAdminPinModal(false);
                    setAdminPinInput('');
                    setAdminPinError(null);
                  }}
                  className="flex-1 bg-[#F3F5F0] text-[#1F4E3D] hover:bg-[#EBF1EC] border border-[#DCE3DC] py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-[#1F4E3D] hover:bg-[#163A2D] text-white py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer shadow-xs"
                >
                  Konfirmasi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
