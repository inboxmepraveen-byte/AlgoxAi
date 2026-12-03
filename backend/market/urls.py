from django.urls import path
from .views import (
    get_market_overview, get_global_indices, search_stocks, 
    get_stock_candles, get_market_screener, get_cpr_data, get_harmonic_data,
    get_market_heatmap, health_check, trigger_nifty_cpr_telegram
)
from .auth_views import register_user, login_user, logout_user, get_current_user

urlpatterns = [
    path('health/', health_check, name='health-check'),
    path('auth/register/', register_user, name='auth-register'),
    path('auth/login/', login_user, name='auth-login'),
    path('auth/logout/', logout_user, name='auth-logout'),
    path('auth/me/', get_current_user, name='auth-me'),
    path('telegram/nifty-cpr/', trigger_nifty_cpr_telegram, name='telegram-nifty-cpr'),
    path('overview/', get_market_overview, name='market-overview'),
    path('screener/', get_market_screener, name='market-screener'),
    path('heatmap/', get_market_heatmap, name='market-heatmap'),
    path('global-indices/', get_global_indices, name='global-indices'),
    path('search/', search_stocks, name='search-stocks'),
    path('candles/', get_stock_candles, name='stock-candles'),
    path('cpr/', get_cpr_data, name='cpr-data'),
    path('harmonic/', get_harmonic_data, name='harmonic-data'),
]
