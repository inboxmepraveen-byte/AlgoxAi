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
