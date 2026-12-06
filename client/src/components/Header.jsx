'use client'
import { memo, useEffect, useState, useRef, useMemo, useCallback } from 'react'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import useMobile from '../hooks/useMobile';
import { BsCart4 } from "react-icons/bs";
import { useSelector } from 'react-redux';
import { GoTriangleDown, GoTriangleUp } from "react-icons/go";
import UserMenu from './UserMenu';
import Divider from './Divider';
import { DisplayPriceInRupees } from '../utils/DisplayPriceInRupees';
import { FaMapMarkerAlt } from 'react-icons/fa';
import { HiPhone, HiMail } from 'react-icons/hi';
import { RiCloseLine } from 'react-icons/ri';
import { BiTimeFive } from 'react-icons/bi';
import Search from './Search'
import { useGlobalContext } from '@/providers/ReactQueryProvider'
import LanguageSwitcher from './LanguageSwitcher'
import { useTranslation } from 'react-i18next'
import { isProduction, linkPrefetch } from '@/lib/devPerformance'
import isAdmin from '../utils/isAdmin'
import {
  DASHBOARD_ADMIN_PATHS,
  DASHBOARD_USER_PATHS,
  AUTH_AND_ACCOUNT_PATHS,
} from '@/config/navigationPrefetch'
import { getLocaleFromPathname, localizePath } from '@/lib/seo/localePaths'

const Dropdown = dynamic(() => import('./Dropdown'), {
  loading: () => (
    <div className="h-9 w-44 animate-pulse rounded-md bg-zinc-800" aria-hidden />
  ),
});

const SideBar = dynamic(() => import('./SideBar'), {
  loading: () => (
    <div className="border-t border-purple-800 bg-white p-4">
      <div className="h-40 w-full animate-pulse rounded bg-gray-100" aria-hidden />
    </div>
  ),
});

const DisplayCartItem = dynamic(() => import('./DisplayCartItem'));

const MenuIcon = ({ size = 24 }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M4 5h16" />
    <path d="M4 12h16" />
    <path d="M4 19h16" />
  </svg>
);

const AccountDropdownPanel = ({ user, onSelect, t, linkPrefetch }) => {
    if (user?._id) {
        return <UserMenu onSelect={onSelect} />
    }
    return (
        <div className="w-64 sm:w-72">
            <Link
                prefetch={linkPrefetch}
                href="/login"
                onClick={onSelect}
                className="block w-full text-center rounded bg-pink-400 hover:bg-pink-500 text-white font-semibold py-2 transition-colors"
            >
                {t('header.signIn')}
            </Link>
            <p className="mt-2 text-center text-xs text-slate-600">
                {t('header.newCustomer')}{' '}
                <Link
                    prefetch={linkPrefetch}
                    href="/register"
                    onClick={onSelect}
                    className="text-pink-600 hover:underline font-medium"
                >
                    {t('header.startHere')}
                </Link>
            </p>
            <Divider />
            <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                    <div className="font-bold mb-2">{t('header.yourLists')}</div>
                    <ul className="space-y-1.5 text-slate-700">
                        <li>
                            <Link prefetch={linkPrefetch} href="/lists?create=1" onClick={onSelect} className="hover:text-pink-600 hover:underline">
                                {t('header.createList')}
                            </Link>
                        </li>
                        <li>
                            <Link prefetch={linkPrefetch} href="/lists" onClick={onSelect} className="hover:text-pink-600 hover:underline">
                                {t('header.findList')}
                            </Link>
                        </li>
                    </ul>
                </div>
                <div>
                    <div className="font-bold mb-2">{t('header.yourAccount')}</div>
                    <ul className="space-y-1.5 text-slate-700">
                        <li>
                            <Link prefetch={linkPrefetch} href="/dashboard/profile" onClick={onSelect} className="hover:text-pink-600 hover:underline">
                                {t('header.account')}
                            </Link>
                        </li>
                        <li>
                            <Link prefetch={linkPrefetch} href="/orders" onClick={onSelect} className="hover:text-pink-600 hover:underline">
                                {t('header.myOrders')}
                            </Link>
                        </li>
                        <li>
                            <Link prefetch={linkPrefetch} href="/dashboard/address" onClick={onSelect} className="hover:text-pink-600 hover:underline">
                                {t('header.addresses')}
                            </Link>
                        </li>
                    </ul>
                </div>
            </div>
        </div>
    )
}

const Header = () => {
    const { t, i18n } = useTranslation()
    const locale = (i18n.resolvedLanguage || i18n.language || 'en').startsWith('fr') ? 'fr' : 'en'
    const [isMobile] = useMobile()
    const pathname = usePathname()
    const pathLocale = getLocaleFromPathname(pathname)
    const isSearchPage = pathname === "/search" || pathname === "/fr/search"
    const router = useRouter()
    const user = useSelector((state) => state?.user)
    const [openUserMenu, setOpenUserMenu] = useState(false)
    const cartItem = useSelector(state => state.cartItem.cart)
    const { totalPrice, totalQty } = useGlobalContext()
    const [openCartSection, setOpenCartSection] = useState(false)
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
    const [categoryDropdown, setCategoryDropdown] = useState(null)
    const [offersDropdownOpen, setOffersDropdownOpen] = useState(false)
    const offersDropdownRef = useRef(null)
    const [offersDropdownMobileOpen, setOffersDropdownMobileOpen] = useState(false)
    const offersDropdownMobileRef = useRef(null)
    const headerRef = useRef(null)
    const searchBarRef = useRef(null)
    const [isClient, setIsClient] = useState(false);
    const [deliveryDate, setDeliveryDate] = useState('');
    const [deliveryDateShort, setDeliveryDateShort] = useState('');
    const [deliveryTime, setDeliveryTime] = useState('');

    const navLinks = useMemo(() => [
        { title: t('header.brands'), path: '/brands' },
        { title: t('header.newHot'), path: '/new-arrival' },
        { title: t('header.blog'), path: '/blog' },
        { title: t('header.contactUs'), path: '/contact' }
    ], [t, i18n.language]);

    const calculateDeliveryDate = useCallback(() => {
        const now = new Date();
        const tomorrow = new Date(now);
        tomorrow.setDate(tomorrow.getDate() + 1);
        
        if (tomorrow.getDay() === 0) {
            tomorrow.setDate(tomorrow.getDate() + 1);
        } else if (tomorrow.getDay() === 6) {
            tomorrow.setDate(tomorrow.getDate() + 2);
        }
        
        const localeTag = locale === 'fr' ? 'fr-FR' : 'en-US';
        setDeliveryDate(
            tomorrow.toLocaleDateString(localeTag, { weekday: 'long', month: 'short', day: 'numeric' })
        );
        setDeliveryDateShort(
            tomorrow.toLocaleDateString(localeTag, { weekday: 'short', month: 'short', day: 'numeric' })
        );
        
        const endOfDay = new Date();
        endOfDay.setHours(23, 59, 59, 999);
        const timeRemaining = endOfDay.getTime() - now.getTime();
        
        const hours = Math.floor(timeRemaining / (1000 * 60 * 60));
        const minutes = Math.floor((timeRemaining % (1000 * 60 * 60)) / (1000 * 60));
        setDeliveryTime(`${hours}h ${minutes}m`);
    }, [locale]);

    const handleCloseUserMenu = useCallback(() => setOpenUserMenu(false), []);
    const handleOpenUserMenu = useCallback(() => setOpenUserMenu(true), []);

    const handleMobileMenuNavigate = useCallback(() => setMobileMenuOpen(false), []);
    const toggleCartSection = useCallback(() => setOpenCartSection(prev => !prev), []);
    const toggleUserMenu = useCallback(() => setOpenUserMenu(prev => !prev), []);
    const toggleMobileMenu = useCallback(() => setMobileMenuOpen(prev => !prev), []);

    useEffect(() => {
        setIsClient(true);
        calculateDeliveryDate();
        const minuteInterval = setInterval(calculateDeliveryDate, 60000);
        return () => clearInterval(minuteInterval);
    }, [calculateDeliveryDate]);

    useEffect(() => { setMobileMenuOpen(false) }, [pathname]);

    useEffect(() => {
        if (!isProduction || !openUserMenu || !user?._id) return undefined;
        const paths = isAdmin(user?.role)
            ? DASHBOARD_ADMIN_PATHS
            : DASHBOARD_USER_PATHS;
        paths.forEach((href) => {
            try {
                router.prefetch(href);
            } catch {
                /* noop */
            }
        });
        return undefined;
    }, [openUserMenu, user?._id, user?.role, router]);

    useEffect(() => {
        if (!isProduction || user?._id) return undefined;
        const t = setTimeout(() => {
            AUTH_AND_ACCOUNT_PATHS.forEach((href) => {
                try {
                    router.prefetch(href);
                } catch {
                    /* noop */
                }
            });
        }, 1600);
        return () => clearTimeout(t);
    }, [user?._id, router]);

    useEffect(() => {
        const handler = (e) => {
            if (!e.target.closest('.desktop-dropdown')) setCategoryDropdown(null);
        };
        if (categoryDropdown) document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [categoryDropdown]);

    useEffect(() => {
        const handler = (e) => {
            if (!e.target.closest('.user-account-menu')) setOpenUserMenu(false);
        };
        if (openUserMenu) document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [openUserMenu]);

    useEffect(() => {
        const handler = (e) => {
            if (offersDropdownRef.current && !offersDropdownRef.current.contains(e.target)) setOffersDropdownOpen(false)
        }
        if (offersDropdownOpen) document.addEventListener('mousedown', handler)
        return () => document.removeEventListener('mousedown', handler)
    }, [offersDropdownOpen]);

    const headerStyle = {
        transition: 'transform 0.3s ease-in-out',
        position: 'sticky',
        width: '100%',
        zIndex: 40
    };
    
    const showSidebar = !pathname.includes('/dashboard');

    return (
        <header ref={headerRef} className="bg-white shadow" style={headerStyle}>
            <div className="bg-pink-400 text-white px-1 py-0 sm:px-2 sm:py-1 flex flex-row flex-nowrap items-center justify-between gap-1 sm:gap-2 text-[9px] leading-tight sm:text-xs lg:text-sm min-h-[18px] sm:min-h-0">
                <div className="flex items-center shrink-0 gap-1.5 sm:gap-3 lg:gap-4">
                    <a
                        href="tel:+237655225569"
                        className="flex items-center gap-0.5 hover:text-purple-200 whitespace-nowrap"
                        aria-label="+237 655 22 55 69"
                    >
                        <HiPhone className="size-2.5 sm:size-3.5 shrink-0" />
                        <span className="hidden min-[400px]:inline lg:inline">+237 655 22 55 69</span>
                    </a>
                    <a
                        href="mailto:esssmakeup@gmail.com"
                        className="flex items-center gap-0.5 hover:text-purple-200"
                        aria-label="esssmakeup@gmail.com"
                    >
                        <HiMail className="size-2.5 sm:size-3.5 shrink-0" />
                        <span className="hidden md:inline">esssmakeup@gmail.com</span>
                    </a>
                </div>
                <div className="flex min-w-0 flex-1 items-center justify-center px-0.5 font-medium">
                    <BiTimeFive className="mr-0.5 size-2.5 shrink-0 animate-pulse sm:mr-1 sm:size-3.5" />
                    <span className="truncate text-center">
                        <span className="hidden lg:inline">{t('header.orderNow')} </span>
                        <span className="lg:hidden">{deliveryDateShort}</span>
                        <span className="hidden lg:inline">{deliveryDate}</span>
                        <span className="mx-0.5">·</span>
                        <span className="font-bold">{deliveryTime}</span>
                        <span className="hidden sm:inline lg:inline"> {t('header.left')}</span>
                    </span>
                </div>
                <div className="flex shrink-0 items-center gap-1 sm:gap-2 lg:gap-4">
                    <LanguageSwitcher compact />
                    <div className="flex items-center cursor-pointer hover:text-purple-200 whitespace-nowrap">
                        <FaMapMarkerAlt className="mr-0.5 size-2.5 shrink-0 sm:mr-1 sm:size-3.5" />
                        <span className="hidden sm:inline">Bonamoussadi, Carrefour Maçon, Douala, Cameroon</span>
                        <span className="sm:hidden">{t('header.store')}</span>
                    </div>
                </div>
            </div>

            <nav className="bg-black text-white px-0 sm:px-4 lg:px-0">
                <div className="flex items-center justify-between gap-0.5">
                    <div className="flex items-center flex-shrink-0">
                        <Link prefetch={linkPrefetch} href={localizePath("/", pathLocale)} className="flex items-center h-full">
                            {/* DESKTOP LOGO OPTIMIZED */}
                            <Image
                                src="/assets/logo.jpg"
                                width={130}
                                height={40}
                                alt="logo"
                                className="hidden lg:block"
                                style={{ maxWidth: "100%", objectFit: "contain", height: "auto" }}
                                priority={true}
                                fetchPriority="high"
                                unoptimized={true}
                            />
                            {/* MOBILE LOGO OPTIMIZED */}
                            <Image
                                src="/assets/logo.jpg"
                                width={120}
                                height={60}
                                alt="logo"
                                className="lg:hidden w-[56px] sm:w-[120px] h-auto shrink-0 ml-0.5"
                                style={{ maxWidth: "100%", objectFit: "contain" }}
                                priority={true}
                                fetchPriority="high"
                                unoptimized={true}
                            />
                        </Link> 
                    </div>
                    {!(isSearchPage && isMobile) && (
                        <div ref={searchBarRef} className="flex-1 min-w-0 px-0.5 sm:px-3 block">
                            <Search />
                        </div>
                    )}

                    <div className="flex flex-wrap">
                        <Link prefetch={linkPrefetch} href="/orders" className="text-base sm:text-lg px-2 no-underline hover:underline hover:text-pink-300 hidden lg:flex items-center">
                            {t('header.myOrders')}
                        </Link>
                    </div>

                    <div className="hidden lg:flex items-center gap-2">
                        <div className="user-account-menu relative" onMouseEnter={handleOpenUserMenu} onMouseLeave={handleCloseUserMenu}>
                            <div onClick={toggleUserMenu} className="flex select-none items-center gap-1 cursor-pointer rounded border border-transparent px-2 py-1 hover:border-white/50 transition-colors">
                                <div className="flex flex-col leading-tight text-left">
                                    <span className="text-xs text-gray-300">
                                        {user?._id
                                            ? t('header.helloUser', { name: (user?.name || '').split(' ')[0] || t('header.account') })
                                            : t('header.helloSignIn')}
                                    </span>
                                    <span className="flex items-center gap-1 text-sm font-bold whitespace-nowrap">
                                        {t('header.accountAndLists')}
                                        {openUserMenu ? <GoTriangleUp size={16} /> : <GoTriangleDown size={16} />}
                                    </span>
                                </div>
                            </div>
                            {openUserMenu && (
                                <div className='absolute right-0 top-full pt-2 z-50'>
                                    <div className='bg-white text-black rounded p-4 w-max min-w-[14rem] max-w-[22rem] shadow-lg'>
                                        <AccountDropdownPanel user={user} onSelect={handleCloseUserMenu} t={t} linkPrefetch={linkPrefetch} />
                                    </div>
                                </div>
                            )}
                        </div>
                        <button onClick={toggleCartSection} className="flex items-center gap-2 bg-pink-400 hover:bg-yellow-400 px-4 py-2 rounded text-white transition-colors duration-200">
                            <div className="animate-bounce"><BsCart4 size={24} /></div>
                            <div className="font-semibold text-sm text-left">
                                {isClient && cartItem[0] ? (
                                    <>
                                        <p>{totalQty} {t('header.items')}</p>
                                        <p>{DisplayPriceInRupees(totalPrice)}</p>
                                    </>
                                ) : <p>{t('header.myCart')}</p>}
                            </div>
                        </button>
                    </div>

                    <div className="lg:hidden flex items-center gap-0.5 flex-shrink-0 pr-2 sm:pr-1.5">
                        <div className="user-account-menu relative max-w-[3.75rem] sm:max-w-none">
                            <button onClick={toggleUserMenu} className="flex flex-col items-start leading-tight text-white px-0.5 py-0.5 w-full">
                                <span className="text-[7px] sm:text-[9px] text-gray-300 truncate w-full">
                                    {user?._id
                                        ? t('header.helloUser', { name: (user?.name || '').split(' ')[0] || t('header.account') })
                                        : t('header.helloSignIn')}
                                </span>
                                <span className="flex items-center gap-0.5 text-[9px] sm:text-[11px] font-bold w-full">
                                    <span className="truncate">{t('header.accountAndLists')}</span>
                                    {openUserMenu ? <GoTriangleUp size={10} className="shrink-0" /> : <GoTriangleDown size={10} className="shrink-0" />}
                                </span>
                            </button>
                            {openUserMenu && (
                                <div className='absolute right-0 top-full pt-2 z-50'>
                                    <div className='bg-white text-black rounded p-3 w-max min-w-[13rem] max-w-[18rem] shadow-lg'>
                                        <AccountDropdownPanel user={user} onSelect={handleCloseUserMenu} t={t} linkPrefetch={linkPrefetch} />
                                    </div>
                                </div>
                            )}
                        </div>
                        <button className="text-white relative shrink-0 p-0.5 ml-1 mr-1.5" onClick={toggleCartSection}>
                            <BsCart4 size={19} />
                            {isClient && totalQty > 0 && (
                                <span className="absolute -top-1 -right-1 text-[9px] leading-none bg-pink-400 px-1 py-0.5 rounded-full font-bold">{totalQty}</span>
                            )}
                        </button>
                    </div>
                </div>
            </nav>

            <div className="lg:hidden bg-black text-white border-t border-white/10 overflow-x-auto scrollbar-none">
                <ul className="flex items-center gap-2.5 px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap">
                    <li className="flex items-center">
                        <button
                            type="button"
                            onClick={toggleMobileMenu}
                            className="flex items-center gap-0.5 hover:text-pink-400 transition-colors"
                        >
                            <MenuIcon size={14} />
                            {t('header.all')}
                        </button>
                    </li>
                    {navLinks.map(link => (
                        <li key={link.path} className="flex items-center hover:text-purple-400">
                            <Link prefetch={linkPrefetch} href={localizePath(link.path, pathLocale)}>{link.title}</Link>
                        </li>
                    ))}
                    <li className="flex items-center hover:text-pink-400">
                        <Link prefetch={linkPrefetch} href={localizePath("/offers", pathLocale)}>{t('header.salesOffers')}</Link>
                    </li>
                </ul>
            </div>

            <div className="hidden lg:block bg-black text-white border-t border-purple-800">
                <div className="relative max-w-screen-2xl mx-auto px-4">
                    <ul className="flex items-center justify-start space-x-6 xl:space-x-10 text-sm whitespace-nowrap">
                        <li className="flex items-center">
                            <button
                                type="button"
                                onClick={toggleMobileMenu}
                                className="flex items-center gap-1.5 px-2 py-2 font-bold hover:text-pink-400 transition-colors"
                            >
                                <MenuIcon size={18} />
                                {t('header.all')}
                            </button>
                        </li>
                        {navLinks.slice(0, 2).map(link => (
                            <li key={link.path} className="flex items-center justify-between hover:text-purple-400 cursor-pointer">
                                <Link prefetch={linkPrefetch} href={localizePath(link.path, pathLocale)}>{link.title}</Link>
                            </li>
                        ))}
                        <li className="flex items-center min-h-[2.5rem]"><Dropdown /></li>
                        {navLinks.slice(2).map(link => (
                            <li key={link.path} className="flex items-center justify-between hover:text-purple-400 cursor-pointer">
                                <Link prefetch={linkPrefetch} href={localizePath(link.path, pathLocale)}>{link.title}</Link>
                            </li>
                        ))}
                        <li className="relative flex items-center cursor-pointer" ref={offersDropdownRef} onMouseEnter={() => setOffersDropdownOpen(true)} onMouseLeave={() => setOffersDropdownOpen(false)}>
                            <button className="flex items-center gap-1 text-white px-2 py-2 hover:text-pink-400 focus:outline-none" onClick={() => setOffersDropdownOpen((o) => !o)} type="button">
                                {t('header.salesOffers')}
                                <GoTriangleDown className={`ml-1 transform transition-transform ${offersDropdownOpen ? 'rotate-180' : ''}`} />
                            </button>
                            {offersDropdownOpen && (
                                <div className="absolute top-full right-0 pt-2 w-40 z-50">
                                    <div className="bg-white text-black rounded shadow-lg">
                                        <Link prefetch={linkPrefetch} href={localizePath("/offers", pathLocale)} className="block px-4 py-2 hover:bg-pink-50 hover:text-pink-700 transition-colors" onClick={() => setOffersDropdownOpen(false)}>{t('header.offers')}</Link>
                                        <Link prefetch={linkPrefetch} href={localizePath("/clearance", pathLocale)} className="block px-4 py-2 hover:bg-pink-50 hover:text-pink-700 transition-colors" onClick={() => setOffersDropdownOpen(false)}>{t('header.clearance')}</Link>
                                    </div>
                                </div>
                            )}
                        </li>
                    </ul>
                </div>
            </div>

            <div
                className={`fixed inset-0 z-50 bg-black backdrop-blur-sm transition-opacity duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${mobileMenuOpen ? "opacity-50" : "opacity-0 pointer-events-none"}`}
                onClick={() => setMobileMenuOpen(false)}
            />
            <div
                className={`fixed top-0 left-0 h-screen z-50 flex flex-col overflow-y-auto bg-white text-black shadow-xl transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${mobileMenuOpen ? "translate-x-0" : "-translate-x-full pointer-events-none"}`}
                style={{ width: '80%', maxWidth: '22rem' }}
            >
                <div className="flex justify-between items-center px-4 py-3 border-b border-gray-100 sticky top-0 bg-white z-10">
                    <Link prefetch={linkPrefetch} href={localizePath("/", pathLocale)} onClick={() => setMobileMenuOpen(false)}>
                        <Image src="/assets/logo.jpg" width={120} height={60} alt="logo" style={{ maxWidth: "100%", objectFit: "contain", height: "auto" }} priority={true} unoptimized={true} />
                    </Link>
                    <button className="text-black" onClick={() => setMobileMenuOpen(false)}><RiCloseLine size={30} /></button>
                </div>
                <div className="block bg-white text-black font-bold">
                    <ul className="flex flex-col">
                        {navLinks.map(link => (
                            <li key={link.path} className="border-b border-gray-700">
                                <Link prefetch={linkPrefetch} href={localizePath(link.path, pathLocale)} className="block text-black px-4 py-4 hover:text-purple-400 transition-colors" onClick={() => setMobileMenuOpen(false)}>{link.title}</Link>
                            </li>
                        ))}
                        <li ref={offersDropdownMobileRef} className="relative border-b border-gray-700">
                            <button className="w-full flex items-center justify-between px-4 py-4 text-black hover:text-pink-400 focus:outline-none transition-colors" onClick={() => setOffersDropdownMobileOpen((open) => !open)} type="button">
                                {t('header.salesOffers')}
                                <GoTriangleDown className={`ml-2 transform transition-transform ${offersDropdownMobileOpen ? 'rotate-180' : ''}`} />
                            </button>
                            {offersDropdownMobileOpen && (
                                <div className="bg-white rounded shadow-lg text-black mt-1 absolute left-4 w-40 z-50">
                                    <Link prefetch={linkPrefetch} href={localizePath("/offers", pathLocale)} className="block px-4 py-2 hover:bg-pink-50 hover:text-pink-700 transition-colors" onClick={() => { setOffersDropdownMobileOpen(false); setMobileMenuOpen(false); }}>{t('header.offers')}</Link>
                                    <Link prefetch={linkPrefetch} href={localizePath("/clearance", pathLocale)} className="block px-4 py-2 hover:bg-pink-50 hover:text-pink-700 transition-colors" onClick={() => { setOffersDropdownMobileOpen(false); setMobileMenuOpen(false); }}>{t('header.clearance')}</Link>
                                </div>
                            )}
                        </li>
                    </ul>
                </div>
                {mobileMenuOpen && showSidebar && (
                    <div className="border-b border-purple-800">
                        <SideBar isMobile={true} onNavigate={handleMobileMenuNavigate} />
                    </div>
                )}
            </div>
            {openCartSection && <DisplayCartItem close={() => setOpenCartSection(false)} />}
        </header>
    )
}

export default memo(Header)
