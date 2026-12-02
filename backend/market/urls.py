from django.urls import path
from .views import (
    get_market_overview, get_global_indices, search_stocks, 
    get_stock_candles, get_market_screener, get_cpr_data, get_harmonic_data,
    get_market_heatmap, health_check, trigger_nifty_cpr_telegram
)

urlpatterns = [
    path('health/', health_check, name='health-check'),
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
