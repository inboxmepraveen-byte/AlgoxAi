from django.conf import settings
from django.db import models


class TelegramAlertLog(models.Model):
    """Persists sent NIFTY 50 Next-Day CPR alerts to prevent duplicates across restarts."""

    target_date = models.CharField(max_length=20, unique=True)
    candle_date = models.CharField(max_length=20)
    cpr_width = models.CharField(max_length=32, blank=True, default="")
    sent_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-sent_at"]

    def __str__(self):
        return f"NIFTY CPR {self.target_date} ({self.cpr_width})"


class UserSessionToken(models.Model):
    """Stores active authentication session tokens backed by the database."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="session_tokens",
    )
    token = models.CharField(max_length=96, unique=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.user.username} ({self.token[:8]}...)"


class MarketDataSnapshot(models.Model):
    """
    Persists the latest confirmed Heatmap / Harmonic / Closing market snapshots
    so cold starts and post-market-close requests serve instantaneously.
    """

    key = models.CharField(max_length=64, unique=True)
    session_key = models.CharField(max_length=64, blank=True, default="")
    payload = models.JSONField(default=dict)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.key} [{self.session_key}]"
