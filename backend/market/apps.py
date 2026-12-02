import os
import sys
from django.apps import AppConfig


class MarketConfig(AppConfig):
    name = 'market'

    def ready(self):
        skip_cmds = {'makemigrations', 'migrate', 'collectstatic', 'check', 'shell', 'test'}
        if any(cmd in sys.argv for cmd in skip_cmds):
            return
        if 'runserver' in sys.argv and '--noreload' not in sys.argv and os.environ.get('RUN_MAIN') != 'true':
            return
        try:
            from .views import init_market_data_worker
            init_market_data_worker()
        except Exception:
            pass
