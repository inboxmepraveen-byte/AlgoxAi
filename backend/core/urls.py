from django.contrib import admin
from django.urls import path, include

urlpatterns = [
    path('admin/', admin.site.urls),
    # Any URL starting with api/v1/ goes to our market app!
    path('api/v1/', include('market.urls')),
]
