import secrets
from django.contrib.auth import get_user_model
from django.db import IntegrityError
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from .models import UserSessionToken

User = get_user_model()


def _serialize_user(user):
    full_name = (user.first_name or "").strip() or user.username.split("@")[0]
    return {
        "id": user.id,
        "full_name": full_name,
        "email": user.email or user.username,
    }


def _extract_bearer_token(request):
    auth_header = request.headers.get("Authorization", "").strip()
    if auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip()
    return request.GET.get("token", "").strip()


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def register_user(request):
    full_name = (request.data.get("full_name") or "").strip()
    email = (request.data.get("email") or "").strip().lower()
    password = request.data.get("password") or ""

    if not full_name:
        return Response({"error": "Full name is required."}, status=400)
    if not email or "@" not in email:
        return Response({"error": "Please enter a valid email address."}, status=400)
    if len(password) < 6:
        return Response({"error": "Password must be at least 6 characters."}, status=400)

    if User.objects.filter(username__iexact=email).exists() or User.objects.filter(email__iexact=email).exists():
        return Response({"error": "An account with this email already exists."}, status=400)

    try:
        user = User.objects.create_user(
            username=email,
            email=email,
            password=password,
            first_name=full_name,
        )
    except IntegrityError:
        return Response({"error": "An account with this email already exists."}, status=400)

    token = secrets.token_urlsafe(48)
    UserSessionToken.objects.create(user=user, token=token)

    return Response({"token": token, "user": _serialize_user(user)}, status=201)


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def login_user(request):
    identifier = (request.data.get("email") or request.data.get("username") or "").strip().lower()
    password = request.data.get("password") or ""

    if not identifier or not password:
        return Response({"error": "Email and password are required."}, status=400)

    user = (
        User.objects.filter(username__iexact=identifier).first()
        or User.objects.filter(email__iexact=identifier).first()
    )
    if not user or not user.check_password(password):
        return Response({"error": "Invalid email or password."}, status=401)

    if not user.is_active:
        return Response({"error": "This account is disabled."}, status=403)

    token = secrets.token_urlsafe(48)
    UserSessionToken.objects.create(user=user, token=token)

    return Response({"token": token, "user": _serialize_user(user)}, status=200)


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def logout_user(request):
    token = _extract_bearer_token(request)
    if token:
        UserSessionToken.objects.filter(token=token).delete()
    return Response({"success": True})


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def get_current_user(request):
    token = _extract_bearer_token(request)
    if not token:
        return Response({"error": "Not authenticated."}, status=401)

    session = UserSessionToken.objects.select_related("user").filter(token=token).first()
    if not session or not session.user.is_active:
        return Response({"error": "Invalid or expired session."}, status=401)

    return Response({"user": _serialize_user(session.user)})

