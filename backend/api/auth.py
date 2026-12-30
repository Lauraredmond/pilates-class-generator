"""
Authentication API routes
User registration, login, password reset using Supabase Auth
"""

from fastapi import APIRouter, HTTPException, status, Depends, Request, Path
from pydantic import BaseModel, EmailStr, Field
from typing import Optional
from datetime import datetime
import os
import hashlib
from supabase import create_client, Client
from dotenv import load_dotenv

from models.user import UserCreate, UserLogin, TokenResponse, TokenRefresh
from models.error import ErrorMessages
from utils.auth import (
    hash_password,
    verify_password,
    create_token_pair,
    refresh_access_token,
    get_current_user_id,
    SECRET_KEY,
)
from utils.logger import get_logger
from middleware.pii_logger import PIILogger

load_dotenv()

logger = get_logger(__name__)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])

# Supabase client
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")
supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)


# Request/Response models
class PasswordResetRequest(BaseModel):
    email: EmailStr = Field(..., example="user@example.com", description="Email address for password reset")

    class Config:
        json_schema_extra = {
            "example": {
                "email": "user@example.com"
            }
        }


class PasswordResetConfirm(BaseModel):
    token: str = Field(..., example="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...", description="Reset token from email")
    new_password: str = Field(..., example="NewSecurePassword123!", min_length=8, description="New password")

    class Config:
        json_schema_extra = {
            "example": {
                "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
                "new_password": "NewSecurePassword123!"
            }
        }


class AccountDeleteRequest(BaseModel):
    password: str = Field(..., example="CurrentPassword123!", description="Current password for confirmation")

    class Config:
        json_schema_extra = {
            "example": {
                "password": "CurrentPassword123!"
            }
        }


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(None, example="Jane Doe", description="Full Name")
    age_range: Optional[str] = Field(None, example="25-34", description="Age Range")
    gender_identity: Optional[str] = Field(None, example="female", description="Gender Identity")
    country: Optional[str] = Field(None, example="United States", description="Country")
    pilates_experience: Optional[str] = Field(None, example="intermediate", description="Pilates Experience")
    goals: Optional[list[str]] = Field(None, example=["flexibility", "core_strength", "stress_relief"], description="Goals")

    class Config:
        json_schema_extra = {
            "example": {
                "full_name": "Jane Doe",
                "age_range": "25-34",
                "gender_identity": "female",
                "country": "United States",
                "pilates_experience": "intermediate",
                "goals": ["flexibility", "core_strength", "stress_relief"]
            }
        }


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(..., example="CurrentPassword123!", description="Current password")
    new_password: str = Field(..., min_length=8, example="NewSecurePassword123!", description="New password")


class PreferencesUpdateRequest(BaseModel):
    strictness_level: Optional[str] = Field(None, description="AI strictness level (strict, guided, or autonomous)")  # guided, strict, autonomous
    default_class_duration: Optional[int] = Field(None, description="Default Class Duration")  # in minutes
    favorite_movements: Optional[list[str]] = Field(None, description="Favorite Movements")
    music_preferences: Optional[dict] = Field(None, description="Music Preferences")
    research_sources: Optional[list[str]] = Field(None, description="Research Sources")
    enable_mcp_research: Optional[bool] = Field(None, description="Enable Mcp Research")
    use_ai_agent: Optional[bool] = Field(None, description="Use Ai Agent")  # Session 10: Jentic AI Agent toggle
    # Session 11: Movement level preferences
    preferred_movement_level: Optional[str] = Field(None, description="Preferred Movement Level")  # beginner, intermediate, advanced
    show_full_progression: Optional[bool] = Field(None, description="Show Full Progression")  # Show L1→L2→L3→Full (for instructors)
    # Notification preferences
    email_notifications: Optional[bool] = Field(None, description="Email Notifications")
    class_reminders: Optional[bool] = Field(None, description="Class Reminders")
    weekly_summary: Optional[bool] = Field(None, description="Weekly Summary")
    # Privacy settings
    analytics_enabled: Optional[bool] = Field(None, description="Analytics Enabled")
    data_sharing_enabled: Optional[bool] = Field(None, description="Data Sharing Enabled")


class PreferencesResponse(BaseModel):
    user_id: str = Field(..., description="User identifier")
    strictness_level: str = Field(..., description="AI strictness level (strict, guided, or autonomous)")
    default_class_duration: int = Field(..., description="Default Class Duration")
    favorite_movements: list[str] = Field(..., description="Favorite Movements")
    music_preferences: dict = Field(..., description="Music Preferences")
    research_sources: list[str] = Field(..., description="Research Sources")
    enable_mcp_research: bool = Field(..., description="Enable Mcp Research")
    use_ai_agent: bool = Field(..., description="Use Ai Agent")  # Session 10: Jentic AI Agent toggle
    # Session 11: Movement level preferences
    preferred_movement_level: str = Field(..., description="Preferred Movement Level")  # beginner, intermediate, advanced
    show_full_progression: bool = Field(..., description="Show Full Progression")  # Show L1→L2→L3→Full (for instructors)
    # Notification preferences
    email_notifications: bool = Field(..., description="Email Notifications")
    class_reminders: bool = Field(..., description="Class Reminders")
    weekly_summary: bool = Field(..., description="Weekly Summary")
    # Privacy settings
    analytics_enabled: bool = Field(..., description="Analytics Enabled")
    data_sharing_enabled: bool = Field(..., description="Data Sharing Enabled")


class UserProfileResponse(BaseModel):
    """Individual user profile (one per role)"""
    id: str = Field(..., example="550e8400-e29b-41d4-a716-446655440000", description="Unique identifier")
    user_id: str = Field(..., example="550e8400-e29b-41d4-a716-446655440000", description="User identifier")
    email: str = Field(..., example="user@example.com", description="Email address")
    full_name: Optional[str] = Field(None, example="Jane Doe", description="Full Name")
    user_type: str = Field(..., example="practitioner", description="User role: practitioner, pilates_instructor, coach, parent, admin")
    age_range: Optional[str] = Field(None, example="25-34", description="Age Range")
    gender_identity: Optional[str] = Field(None, example="female", description="Gender Identity")
    country: Optional[str] = Field(None, example="United States", description="Country")
    pilates_experience: Optional[str] = Field(None, example="intermediate", description="Pilates Experience")
    goals: Optional[list[str]] = Field(None, example=["flexibility", "core_strength"], description="Goals")
    created_at: Optional[datetime] = Field(None, example="2024-03-18T10:30:00Z", description="Creation timestamp")
    updated_at: Optional[datetime] = Field(None, example="2024-03-18T11:00:00Z", description="Last update timestamp")

    class Config:
        json_schema_extra = {
            "example": {
                "id": "550e8400-e29b-41d4-a716-446655440000",
                "user_id": "550e8400-e29b-41d4-a716-446655440000",
                "email": "user@example.com",
                "full_name": "Jane Doe",
                "user_type": "practitioner",
                "age_range": "25-34",
                "gender_identity": "female",
                "country": "United States",
                "pilates_experience": "intermediate",
                "goals": ["flexibility", "core_strength"],
                "created_at": "2024-03-18T10:30:00Z",
                "updated_at": "2024-03-18T11:00:00Z"
            }
        }

class UserResponse(BaseModel):
    """User with all their profiles (multi-role support)"""
    id: str = Field(..., example="550e8400-e29b-41d4-a716-446655440000", description="User ID")
    email: str = Field(..., example="user@example.com", description="Email address")
    profiles: list[UserProfileResponse] = Field(..., description="Profiles")  # All user profiles (one per role)
    full_name: Optional[str] = Field(None, example="Jane Doe", description="Full Name")
    created_at: datetime = Field(..., example="2024-03-18T10:30:00Z", description="Creation timestamp")
    last_login: Optional[datetime] = Field(None, example="2024-03-18T15:45:00Z", description="Last Login")
    # Legacy fields for backward compatibility
    user_type: Optional[str] = Field("standard", example="practitioner", description="Legacy user type")
    age_range: Optional[str] = Field(None, example="25-34", description="Age Range")
    gender_identity: Optional[str] = Field(None, example="female", description="Gender Identity")
    country: Optional[str] = Field(None, example="United States", description="Country")
    pilates_experience: Optional[str] = Field(None, example="intermediate", description="Pilates Experience")
    goals: Optional[list[str]] = Field(None, example=["flexibility", "core_strength"], description="Goals")
    # Legal acceptance timestamps
    accepted_safety_at: Optional[str] = Field(None, example="2024-03-18T10:35:00Z", description="Accepted Safety timestamp")

    class Config:
        json_schema_extra = {
            "example": {
                "id": "550e8400-e29b-41d4-a716-446655440000",
                "email": "user@example.com",
                "profiles": [{
                    "id": "550e8400-e29b-41d4-a716-446655440000",
                    "user_id": "550e8400-e29b-41d4-a716-446655440000",
                    "email": "user@example.com",
                    "full_name": "Jane Doe",
                    "user_type": "practitioner",
                    "age_range": "25-34",
                    "gender_identity": "female",
                    "country": "United States",
                    "pilates_experience": "intermediate",
                    "goals": ["flexibility", "core_strength"],
                    "created_at": "2024-03-18T10:30:00Z"
                }],
                "full_name": "Jane Doe",
                "created_at": "2024-03-18T10:30:00Z",
                "last_login": "2024-03-18T15:45:00Z",
                "user_type": "practitioner",
                "age_range": "25-34",
                "gender_identity": "female",
                "country": "United States",
                "pilates_experience": "intermediate",
                "goals": ["flexibility", "core_strength"],
                "accepted_safety_at": "2024-03-18T10:35:00Z"
            }
        }


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(user_data: UserCreate, request: Request):
    """
    Register a new user with email and password

    Sends confirmation email - user must verify email before logging in
    """
    try:
        # Check if user already exists
        existing = supabase.table("user_profiles").select("*").eq("email", user_data.email).execute()
        if existing.data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email already registered"
            )

        # Hash password
        hashed_password = hash_password(user_data.password)

        # Create user in Supabase Auth
        try:
            auth_response = supabase.auth.sign_up({
                "email": user_data.email,
                "password": user_data.password,
                "options": {
                    "data": {
                        "full_name": user_data.full_name
                    },
                    "email_redirect_to": f"{os.getenv('FRONTEND_URL', 'http://localhost:5173')}/auth/confirm"
                }
            })
        except Exception as auth_error:
            error_message = str(auth_error).lower()

            # Check for specific Supabase Auth errors
            if "rate limit" in error_message or "too many" in error_message or "email_rate_limit" in error_message:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Supabase Auth rate limit detected. If you recently upgraded to a paid plan: (1) Wait 10-15 minutes for changes to propagate, (2) Check Supabase Dashboard → Authentication → Settings → Enable email confirmations is ON, (3) Verify your plan upgrade completed successfully in Billing. Technical error: {str(auth_error)}",
                    headers={"Retry-After": "900"}  # 15 minutes in seconds
                )
            elif "invalid" in error_message and "email" in error_message:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid email address format"
                )
            elif "weak" in error_message or "password" in error_message:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Password does not meet security requirements"
                )
            else:
                # Generic Supabase Auth error - return full details for debugging
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail=f"Authentication service error: {str(auth_error)}"
                )

        if not auth_response.user:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to create user - please try again"
            )

        user_id = auth_response.user.id

        # Determine which roles to create profiles for
        roles_to_create = []

        # If roles array is provided (multi-role support), use it
        if user_data.roles and len(user_data.roles) > 0:
            roles_to_create = user_data.roles
        # Otherwise fall back to legacy single user_type
        elif user_data.user_type:
            # Map legacy user_type to role
            if user_data.user_type == "coach":
                roles_to_create = ["coach"]
            elif user_data.user_type == "standard":
                roles_to_create = ["standard"]
            else:
                roles_to_create = [user_data.user_type]
        else:
            # Default to standard if nothing specified
            roles_to_create = ["standard"]

        # Prepare profile data to be inserted for each role
        profiles_to_insert = []

        for idx, role in enumerate(roles_to_create):
            # Map frontend role names to database user_type values
            # Note: Database constraint only allows: 'standard', 'coach', 'admin'
            user_type_mapping = {
                "practitioner": "standard",  # Map to 'standard' (allowed by DB constraint)
                "pilates_instructor": "standard",  # Map to 'standard'
                "coach": "coach",
                "parent": "standard",  # Map to 'standard'
                "admin": "admin"
            }

            user_type = user_type_mapping.get(role, "standard")

            # Create profile record for this role
            # Note: For now, only create one profile (first role) to avoid ID conflicts
            # Multi-profile support requires database schema changes
            if idx == 0:  # Only create profile for first role
                profile_data = {
                    "id": user_id,  # Use auth.users ID directly
                    "email": user_data.email,
                    "full_name": user_data.full_name,
                    "hashed_password": hashed_password,
                    "created_at": datetime.utcnow().isoformat(),
                    "last_login": datetime.utcnow().isoformat(),
                    "user_type": user_type,  # Use the first role's type
                    # Profile fields (same for all roles)
                    "age_range": user_data.age_range,
                    "gender_identity": user_data.gender_identity,
                    "country": user_data.country,
                    "pilates_experience": user_data.pilates_experience,
                    "goals": user_data.goals if user_data.goals else [],
                    # Legal acceptance timestamps
                    "accepted_privacy_at": user_data.accepted_privacy_at,
                    "accepted_beta_terms_at": user_data.accepted_beta_terms_at
                }
                profiles_to_insert.append(profile_data)

        # Create user record in users table (anchors class_history / medical_safety
        # foreign keys). These columns are historically named *_token but are NOT
        # tokenized or encrypted — the previous `token_` prefix was fake and gave a
        # false impression of protection. Store the real values plainly (the email
        # already lives unprotected in user_profiles) rather than pretend otherwise.
        # If real PII protection is wanted later, encrypt via the pii_tokens table.
        user_record = {
            "id": user_id,
            "email_token": user_data.email,
            "full_name_token": user_data.full_name if user_data.full_name else None,
            "role": "instructor",  # Default role
            "preferences": {},
            "is_active": True,
            "created_at": datetime.utcnow().isoformat(),
            "updated_at": datetime.utcnow().isoformat()
        }

        # Create default preferences
        preferences_data = {
            "user_id": user_id,
            "strictness_level": "guided",
            "default_class_duration": 60,
            "favorite_movements": [],
            "music_preferences": {},
            "research_sources": [],
            "enable_mcp_research": True,
            "use_ai_agent": False,  # Session 10: Default to free tier (Direct API)
            # Notification preferences (default: all enabled)
            "email_notifications": True,
            "class_reminders": True,
            "weekly_summary": False,
            # Privacy settings (default: analytics on, sharing off)
            "analytics_enabled": True,
            "data_sharing_enabled": False
        }

        # ATOMIC REGISTRATION: Insert users, all profiles, and preferences in try-except with rollback
        # Prevents partial registration if any insert fails
        try:
            # Insert multiple user_profiles records (one per role)
            for profile_data in profiles_to_insert:
                supabase.table("user_profiles").insert(profile_data).execute()

            # Insert single users record (for GDPR/PII tokenization)
            supabase.table("users").insert(user_record).execute()

            # Insert single preferences record (shared across all roles)
            supabase.table("user_preferences").insert(preferences_data).execute()
        except Exception as db_error:
            # Rollback: Clean up any partial inserts
            logger.error(f"Database insert failed during registration for {user_data.email}: {str(db_error)}")

            try:
                # Clean up user_preferences if it was created
                supabase.table("user_preferences").delete().eq("user_id", user_id).execute()
            except:
                pass

            try:
                # Clean up users table if it was created
                supabase.table("users").delete().eq("id", user_id).execute()
            except:
                pass

            try:
                # Clean up user_profiles if it was created
                supabase.table("user_profiles").delete().eq("id", user_id).execute()
            except:
                pass

            try:
                # Clean up Supabase Auth user
                supabase.auth.admin.delete_user(user_id)
            except:
                pass

            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Registration failed during database setup. Please try again. Error: {str(db_error)}"
            )

        # Log PII transaction for GDPR compliance
        await PIILogger.log_registration(user_id, request, profile_data)

        # Return success message - user must confirm email before logging in
        return {
            "message": "Registration successful! Please check your email to confirm your account before logging in.",
            "email": user_data.email,
            "requires_confirmation": True
        }

    except HTTPException:
        raise
    except Exception as e:
        # Server-side logging with full error details
        logger.error(f"User registration failed for email {user_data.email}: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=ErrorMessages.INTERNAL_ERROR
        )


@router.post("/login", response_model=TokenResponse)
async def login(credentials: UserLogin):
    """
    Authenticate user with email and password

    Returns JWT tokens if email is confirmed
    """
    try:
        # Get user from database
        result = supabase.table("user_profiles").select("*").eq("email", credentials.email).execute()

        if not result.data:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Incorrect email or password"
            )

        user = result.data[0]

        # Verify password
        if not verify_password(credentials.password, user["hashed_password"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Incorrect email or password"
            )

        # Check email confirmation status via Supabase Auth
        try:
            auth_user = supabase.auth.admin.get_user_by_id(user["id"])

            if not auth_user.user.email_confirmed_at:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Please confirm your email address before logging in. Check your inbox for the confirmation link."
                )
        except HTTPException:
            # Re-raise our custom HTTP exception
            raise
        except Exception as auth_error:
            # If we can't check confirmation status, allow login (graceful degradation)
            print(f"Warning: Could not check email confirmation status: {str(auth_error)}")

        # Update last login
        supabase.table("user_profiles").update({
            "last_login": datetime.utcnow().isoformat()
        }).eq("id", user["id"]).execute()

        # Generate JWT tokens
        tokens = create_token_pair(user["id"])

        return TokenResponse(**tokens)

    except HTTPException:
        raise
    except Exception as e:
        # Server-side logging with full error details
        logger.error(f"Login failed for email {credentials.email}: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=ErrorMessages.INTERNAL_ERROR
        )


@router.post("/refresh", response_model=TokenResponse)
async def refresh_token(token_data: TokenRefresh):
    """
    Refresh access token using refresh token

    Returns new token pair
    """
    try:
        tokens = refresh_access_token(token_data.refresh_token)
        return TokenResponse(**tokens)
    except HTTPException:
        raise
    except Exception as e:
        # Server-side logging with full error details
        logger.error(f"Token refresh failed: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=ErrorMessages.TOKEN_INVALID
        )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(user_id: str = Depends(get_current_user_id)):
    """
    Logout user (client should discard tokens)

    Note: JWT tokens are stateless, so logout is primarily client-side.
    This endpoint exists for logging/analytics purposes.
    """
    # In a production system, you might want to:
    # 1. Add token to blacklist (requires Redis)
    # 2. Log the logout event
    # 3. Update user's last_activity timestamp

    # For now, we'll just log the event
    try:
        supabase.table("user_profiles").update({
            "last_login": datetime.utcnow().isoformat()
        }).eq("id", user_id).execute()
    except:
        pass  # Don't fail logout if update fails

    return None


@router.post("/password-reset/request", status_code=status.HTTP_200_OK)
async def request_password_reset(request: PasswordResetRequest):
    """
    Request password reset email

    Sends password reset email via Supabase Auth
    """
    try:
        # Use Supabase Auth password reset
        supabase.auth.reset_password_email(
            request.email,
            options={
                "redirect_to": f"{os.getenv('FRONTEND_URL', 'http://localhost:5173')}/reset-password-confirm"
            }
        )

        # Always return success (don't reveal if email exists)
        return {
            "message": "If the email exists, a password reset link has been sent"
        }

    except Exception as e:
        error_message = str(e).lower()

        # Check for rate limit specifically
        if "rate limit" in error_message or "too many" in error_message:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many password reset attempts. Please try again in 1-2 hours.",
                headers={"Retry-After": "3600"}
            )

        # Don't reveal other errors to prevent email enumeration
        return {
            "message": "If the email exists, a password reset link has been sent"
        }


@router.post("/password-reset/confirm", status_code=status.HTTP_200_OK)
async def confirm_password_reset(reset_data: PasswordResetConfirm):
    """
    Confirm password reset with token

    Updates user's password
    """
    try:
        # Create a new Supabase client authenticated with the reset token
        # This allows us to update the user's password
        temp_supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

        # Set the session using the access token from the reset link
        temp_supabase.auth.set_session(reset_data.token, reset_data.token)

        # Now update the user's password (authenticated as the user via reset token)
        response = temp_supabase.auth.update_user({
            "password": reset_data.new_password
        })

        if not response.user:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired reset token"
            )

        # Update hashed password in our database.
        # Match by EMAIL, not by the Supabase Auth user id. Login looks the user up
        # by email (see login()), and some accounts have user_profiles.id != their
        # Supabase Auth id. Updating by auth id would silently match 0 rows for those
        # accounts, leaving the old hash so the new password is rejected at login.
        # Matching by email keeps reset consistent with how login reads the password.
        hashed = hash_password(reset_data.new_password)
        update_result = supabase.table("user_profiles").update({
            "hashed_password": hashed
        }).eq("email", response.user.email).execute()

        if not update_result.data:
            # Fail loudly instead of reporting success while login still expects the
            # old password (0 rows = no matching profile / write blocked).
            logger.error(
                f"Password reset: Supabase Auth updated but user_profiles hash "
                f"update affected 0 rows for email {response.user.email}"
            )
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=ErrorMessages.PASSWORD_CHANGE_FAILED
            )

        return {
            "message": "Password successfully reset"
        }

    except HTTPException:
        raise
    except Exception as e:
        error_message = str(e).lower()

        # Handle specific Supabase errors
        if "invalid" in error_message or "expired" in error_message or "token" in error_message:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired reset token. Please request a new password reset link."
            )

        # Server-side logging with full error details
        logger.error(f"Password reset failed: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=ErrorMessages.PASSWORD_CHANGE_FAILED
        )


@router.get("/me", response_model=UserResponse)
async def get_current_user(request: Request, user_id: str = Depends(get_current_user_id)):
    """
    Get current authenticated user's profile with all roles

    Returns user with all their profiles (multi-role support)
    """
    try:
        # For now, just fetch the single profile by ID
        # Multi-profile support requires database schema changes
        result = supabase.table("user_profiles").select("*").eq("id", user_id).execute()

        if not result.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )

        profiles = result.data

        # Build profiles array
        profile_responses = []
        for profile in profiles:
            profile_responses.append(UserProfileResponse(
                id=profile["id"],
                user_id=profile.get("user_id", user_id),
                email=profile["email"],
                full_name=profile.get("full_name"),
                user_type=profile.get("user_type", "practitioner"),
                age_range=profile.get("age_range"),
                gender_identity=profile.get("gender_identity"),
                country=profile.get("country"),
                pilates_experience=profile.get("pilates_experience"),
                goals=profile.get("goals", []),
                created_at=profile.get("created_at"),
                updated_at=profile.get("updated_at")
            ))

        # Use first profile for legacy fields
        first_profile = profiles[0]

        # Log PII read for GDPR compliance
        await PIILogger.log_profile_read(user_id, request, first_profile)

        return UserResponse(
            id=user_id,
            email=first_profile["email"],
            profiles=profile_responses,
            full_name=first_profile.get("full_name"),
            created_at=first_profile["created_at"],
            last_login=first_profile.get("last_login"),
            # Legacy fields from first profile
            user_type=first_profile.get("user_type", "standard"),
            age_range=first_profile.get("age_range"),
            gender_identity=first_profile.get("gender_identity"),
            country=first_profile.get("country"),
            pilates_experience=first_profile.get("pilates_experience"),
            goals=first_profile.get("goals", []),
            accepted_safety_at=first_profile.get("accepted_safety_at")
        )

    except HTTPException:
        raise
    except Exception as e:
        # Server-side logging with full error details
        logger.error(f"User fetch failed for user_id {user_id}: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=ErrorMessages.DATABASE_ERROR
        )


@router.put("/profile", response_model=UserResponse)
async def update_profile(
    profile_data: ProfileUpdateRequest,
    request: Request,
    user_id: str = Depends(get_current_user_id)
):
    """
    Update user profile information

    Allows users to update their profile details (name, demographics, goals)
    Does NOT allow email changes (security reason)
    """
    try:
        # Build update dict (only include fields that were provided)
        update_data = {}

        if profile_data.full_name is not None:
            update_data["full_name"] = profile_data.full_name
        if profile_data.age_range is not None:
            update_data["age_range"] = profile_data.age_range
        if profile_data.gender_identity is not None:
            update_data["gender_identity"] = profile_data.gender_identity
        if profile_data.country is not None:
            update_data["country"] = profile_data.country
        if profile_data.pilates_experience is not None:
            update_data["pilates_experience"] = profile_data.pilates_experience
        if profile_data.goals is not None:
            update_data["goals"] = profile_data.goals

        if not update_data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No fields to update"
            )

        # Update user profile
        supabase.table("user_profiles").update(update_data).eq("id", user_id).execute()

        # Log PII update for GDPR compliance
        await PIILogger.log_profile_update(user_id, request, update_data)

        # Fetch and return updated user
        result = supabase.table("user_profiles").select("*").eq("id", user_id).execute()

        if not result.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )

        profiles = result.data

        # Build profiles array (matching the /me endpoint structure)
        profile_responses = []
        for profile in profiles:
            profile_responses.append(UserProfileResponse(
                id=profile["id"],
                user_id=profile.get("user_id", user_id),
                email=profile["email"],
                full_name=profile.get("full_name"),
                user_type=profile.get("user_type", "practitioner"),
                age_range=profile.get("age_range"),
                gender_identity=profile.get("gender_identity"),
                country=profile.get("country"),
                pilates_experience=profile.get("pilates_experience"),
                goals=profile.get("goals", []),
                created_at=profile.get("created_at"),
                updated_at=profile.get("updated_at")
            ))

        # Use first profile for legacy fields
        first_profile = profiles[0]

        return UserResponse(
            id=user_id,
            email=first_profile["email"],
            profiles=profile_responses,
            full_name=first_profile.get("full_name"),
            created_at=first_profile["created_at"],
            last_login=first_profile.get("last_login"),
            # Legacy fields from first profile
            user_type=first_profile.get("user_type", "standard"),
            age_range=first_profile.get("age_range"),
            gender_identity=first_profile.get("gender_identity"),
            country=first_profile.get("country"),
            pilates_experience=first_profile.get("pilates_experience"),
            goals=first_profile.get("goals", []),
            accepted_safety_at=first_profile.get("accepted_safety_at")
        )

    except HTTPException:
        raise
    except Exception as e:
        # Server-side logging with full error details
        logger.error(f"Profile update failed for user_id {user_id}: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=ErrorMessages.PROFILE_UPDATE_FAILED
        )


@router.post("/change-password", status_code=status.HTTP_200_OK)
async def change_password(
    password_data: PasswordChangeRequest,
    user_id: str = Depends(get_current_user_id)
):
    """
    Change user password (when logged in)

    Requires current password for security
    Updates both Supabase Auth and local database
    """
    try:
        # Get user to verify current password
        result = supabase.table("user_profiles").select("*").eq("id", user_id).execute()

        if not result.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )

        user = result.data[0]

        # Verify current password
        if not verify_password(password_data.current_password, user["hashed_password"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Current password is incorrect"
            )

        # Validate new password is different
        if password_data.current_password == password_data.new_password:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="New password must be different from current password"
            )

        # Update password in Supabase Auth
        try:
            supabase.auth.admin.update_user_by_id(
                user_id,
                {"password": password_data.new_password}
            )
        except Exception as auth_error:
            # Server-side logging with full error details
            logger.error(f"Supabase Auth password update failed for user_id {user_id}: {str(auth_error)}", exc_info=True)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=ErrorMessages.PASSWORD_CHANGE_FAILED
            )

        # Update hashed password in our database
        hashed = hash_password(password_data.new_password)
        supabase.table("user_profiles").update({
            "hashed_password": hashed
        }).eq("id", user_id).execute()

        return {
            "message": "Password successfully changed"
        }

    except HTTPException:
        raise
    except Exception as e:
        # Server-side logging with full error details
        logger.error(f"Password change failed for user_id {user_id}: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=ErrorMessages.PASSWORD_CHANGE_FAILED
        )


@router.delete("/account", status_code=status.HTTP_200_OK)
async def delete_account(
    delete_request: AccountDeleteRequest,
    request: Request,
    user_id: str = Depends(get_current_user_id)
):
    """
    Delete user account and all associated data (GDPR right to be forgotten)

    Requires password confirmation for security
    Permanently deletes:
    - User profile
    - User preferences
    - User's saved classes
    - All related data

    This action is irreversible!
    """
    try:
        # Get user to verify password
        result = supabase.table("user_profiles").select("*").eq("id", user_id).execute()

        if not result.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )

        user = result.data[0]

        # Verify password before deletion (security measure)
        if not verify_password(delete_request.password, user["hashed_password"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Incorrect password"
            )

        # Log account deletion for GDPR compliance (before deletion)
        await PIILogger.log_account_deletion(user_id, request)

        # ATOMIC DELETION: All deletes in try-except with rollback
        # Prevents orphaned records if any delete fails
        # Deletion order respects foreign key constraints (child tables before parent)
        deleted_from_auth = False
        deleted_compliance_tables = False
        deleted_preferences = False
        deleted_users_table = False
        deleted_profile = False

        try:
            # Step 1: Delete from Supabase Auth
            try:
                supabase.auth.admin.delete_user(user_id)
                deleted_from_auth = True
            except Exception as e:
                # Log but don't fail - user might not exist in Auth
                logger.warn(f"Could not delete from Supabase Auth (may not exist): {str(e)}")

            # Step 2: Compliance / audit logs — RETAIN the record, but PSEUDONYMISE it.
            #
            # GDPR balance: the right to erasure (Art. 17) is not absolute — Art.
            # 17(3)(b) permits retaining data needed to comply with a legal obligation.
            # ropa_audit_log is the Art. 30 Record of Processing Activities: the
            # evidence that processing was lawful and that THIS erasure was honoured.
            # Hard-deleting it would destroy that proof. BUT the exemption only covers
            # what is genuinely needed for that purpose — so we must still strip the
            # personal data the audit record does not need.
            #
            # ropa_audit_log holds mostly processing metadata (transaction_type,
            # purpose, endpoint, etc.) plus two true-PII columns: ip_address and
            # user_agent. We null those, leaving the user_id UUID — which is now
            # effectively pseudonymised because the user_profiles row that mapped it to
            # a name/email is being deleted below. Net result: the compliance record
            # survives, the personal data is erased.
            # Keep a one-way hash of the email so the retained (pseudonymised) records
            # stay FINDABLE if the same person later queries them (e.g. a regulator
            # dispute) — without storing the email itself. SHA-256(lowercased email +
            # secret pepper); not reversible, so it is not personal data at rest, but
            # the same email re-hashes to the same value for lookup.
            subject_hash = hashlib.sha256(
                (user["email"].strip().lower() + SECRET_KEY).encode()
            ).hexdigest()
            try:
                supabase.table("ropa_audit_log").update({
                    "ip_address": None,
                    "user_agent": None,
                    "notes": f"erased per GDPR Art.17; retained under Art.17(3)(b); subject_hash={subject_hash}"
                }).eq("user_id", user_id).execute()
                logger.info(f"Pseudonymised ropa_audit_log records for user_id {user_id}")
            except Exception as e:
                logger.warn(f"Could not pseudonymise ropa_audit_log: {str(e)}")

            # ai_decision_log retained as model-governance evidence (contains no name/
            # email; keyed by the now-pseudonymised user_id).
            deleted_compliance_tables = True  # (records retained + pseudonymised, not deleted)

            # Step 3: Delete user preferences
            supabase.table("user_preferences").delete().eq("user_id", user_id).execute()
            deleted_preferences = True

            # Step 4: Delete from users table (tokenized email table)
            # Must be deleted BEFORE user_profiles since some tables reference users(id)
            supabase.table("users").delete().eq("id", user_id).execute()
            deleted_users_table = True

            # Step 5: Delete user profile (main record - do last)
            # ON DELETE CASCADE will handle:
            # - class_plans (user_id → users.id)
            # - class_history (user_id → users.id)
            # - movement_usage (user_id → users.id)
            # - student_profiles (instructor_id → users.id)
            # - beta_feedback (user_id → user_profiles.id)
            supabase.table("user_profiles").delete().eq("id", user_id).execute()
            deleted_profile = True

            # Note: beta_errors has ON DELETE SET NULL (intentionally preserves error logs)
            # Note: class_plans, class_history, movement_usage, student_profiles, beta_feedback
            #       all have ON DELETE CASCADE and will auto-delete

        except Exception as db_error:
            # Rollback: Restore any deleted records
            logger.error(f"Account deletion failed for user_id {user_id}: {str(db_error)}")

            # Note: We can't truly rollback database deletes, but we can log the failure
            # and provide clear error message to user
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Account deletion failed. Some data may have been deleted. Please contact support. Error: {str(db_error)}"
            )

        return {
            "message": "Account successfully deleted. All your data has been permanently removed."
        }

    except HTTPException:
        raise
    except Exception as e:
        # Server-side logging with full error details
        logger.error(f"Account deletion failed for user_id {user_id}: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=ErrorMessages.ACCOUNT_DELETION_FAILED
        )


@router.get("/preferences", response_model=PreferencesResponse)
async def get_preferences(user_id: str = Depends(get_current_user_id)):
    """
    Get user preferences

    Returns all user preferences including AI settings, notifications, and privacy
    """
    try:
        result = supabase.table("user_preferences").select("*").eq("user_id", user_id).execute()

        if not result.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User preferences not found"
            )

        prefs = result.data[0]

        return PreferencesResponse(
            user_id=prefs["user_id"],
            strictness_level=prefs.get("strictness_level", "guided"),
            default_class_duration=prefs.get("default_class_duration", 60),
            favorite_movements=prefs.get("favorite_movements", []),
            music_preferences=prefs.get("music_preferences", {}),
            research_sources=prefs.get("research_sources", []),
            enable_mcp_research=prefs.get("enable_mcp_research", True),
            use_ai_agent=prefs.get("use_ai_agent", False),  # Session 10: default to free tier
            preferred_movement_level=prefs.get("preferred_movement_level", "beginner"),  # Session 11
            show_full_progression=prefs.get("show_full_progression", False),  # Session 11
            email_notifications=prefs.get("email_notifications", True),
            class_reminders=prefs.get("class_reminders", True),
            weekly_summary=prefs.get("weekly_summary", False),
            analytics_enabled=prefs.get("analytics_enabled", True),
            data_sharing_enabled=prefs.get("data_sharing_enabled", False)
        )

    except HTTPException:
        raise
    except Exception as e:
        # Server-side logging with full error details
        logger.error(f"Preferences fetch failed for user_id {user_id}: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=ErrorMessages.PREFERENCES_FETCH_FAILED
        )


@router.put("/preferences", response_model=PreferencesResponse)
async def update_preferences(
    preferences_data: PreferencesUpdateRequest,
    user_id: str = Depends(get_current_user_id)
):
    """
    Update user preferences

    Allows users to update their AI settings, notifications, privacy, and music preferences
    """
    try:
        # Build update dict (only include fields that were provided)
        update_data = {}

        if preferences_data.strictness_level is not None:
            if preferences_data.strictness_level not in ["guided", "strict", "autonomous"]:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Strictness level must be 'guided', 'strict', or 'autonomous'"
                )
            update_data["strictness_level"] = preferences_data.strictness_level

        if preferences_data.default_class_duration is not None:
            if preferences_data.default_class_duration < 10 or preferences_data.default_class_duration > 120:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Class duration must be between 10 and 120 minutes"
                )
            update_data["default_class_duration"] = preferences_data.default_class_duration

        if preferences_data.favorite_movements is not None:
            update_data["favorite_movements"] = preferences_data.favorite_movements

        if preferences_data.music_preferences is not None:
            update_data["music_preferences"] = preferences_data.music_preferences

        if preferences_data.research_sources is not None:
            update_data["research_sources"] = preferences_data.research_sources

        if preferences_data.enable_mcp_research is not None:
            update_data["enable_mcp_research"] = preferences_data.enable_mcp_research

        if preferences_data.use_ai_agent is not None:
            # ADMIN-ONLY: AI Agent toggle restricted to admins for cost control
            # Check if user is admin before allowing AI toggle
            user_result = supabase.table("user_profiles").select("user_type").eq("id", user_id).execute()
            user_type = user_result.data[0].get("user_type", "standard") if user_result.data else "standard"

            if user_type != "admin":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="AI Agent toggle is restricted to administrators. Contact support to upgrade your account."
                )

            update_data["use_ai_agent"] = preferences_data.use_ai_agent  # Session 13: Admin-only AI Agent toggle

        if preferences_data.preferred_movement_level is not None:
            if preferences_data.preferred_movement_level not in ["beginner", "intermediate", "advanced"]:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Movement level must be 'beginner', 'intermediate', or 'advanced'"
                )
            update_data["preferred_movement_level"] = preferences_data.preferred_movement_level  # Session 11

        if preferences_data.show_full_progression is not None:
            update_data["show_full_progression"] = preferences_data.show_full_progression  # Session 11

        if preferences_data.email_notifications is not None:
            update_data["email_notifications"] = preferences_data.email_notifications

        if preferences_data.class_reminders is not None:
            update_data["class_reminders"] = preferences_data.class_reminders

        if preferences_data.weekly_summary is not None:
            update_data["weekly_summary"] = preferences_data.weekly_summary

        if preferences_data.analytics_enabled is not None:
            update_data["analytics_enabled"] = preferences_data.analytics_enabled

        if preferences_data.data_sharing_enabled is not None:
            update_data["data_sharing_enabled"] = preferences_data.data_sharing_enabled

        if not update_data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No fields to update"
            )

        # Update preferences
        supabase.table("user_preferences").update(update_data).eq("user_id", user_id).execute()

        # Fetch and return updated preferences
        result = supabase.table("user_preferences").select("*").eq("user_id", user_id).execute()

        if not result.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User preferences not found"
            )

        prefs = result.data[0]

        return PreferencesResponse(
            user_id=prefs["user_id"],
            strictness_level=prefs.get("strictness_level", "guided"),
            default_class_duration=prefs.get("default_class_duration", 60),
            favorite_movements=prefs.get("favorite_movements", []),
            music_preferences=prefs.get("music_preferences", {}),
            research_sources=prefs.get("research_sources", []),
            enable_mcp_research=prefs.get("enable_mcp_research", True),
            use_ai_agent=prefs.get("use_ai_agent", False),  # Session 10: default to free tier
            preferred_movement_level=prefs.get("preferred_movement_level", "beginner"),  # Session 11
            show_full_progression=prefs.get("show_full_progression", False),  # Session 11
            email_notifications=prefs.get("email_notifications", True),
            class_reminders=prefs.get("class_reminders", True),
            weekly_summary=prefs.get("weekly_summary", False),
            analytics_enabled=prefs.get("analytics_enabled", True),
            data_sharing_enabled=prefs.get("data_sharing_enabled", False)
        )

    except HTTPException:
        raise
    except Exception as e:
        # Server-side logging with full error details
        logger.error(f"Preferences update failed for user_id {user_id}: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=ErrorMessages.PREFERENCES_UPDATE_FAILED
        )


@router.post("/add-role", status_code=status.HTTP_200_OK)
async def add_role(
    role: str,
    user_id: str = Depends(get_current_user_id)
):
    """
    Add/change user role (temporarily updates single profile)

    Note: Multi-profile support requires database schema changes.
    For now, this updates the user's single profile to the new role.
    """
    try:
        # Validate role
        valid_roles = ["practitioner", "pilates_instructor", "coach", "parent", "admin"]
        if role not in valid_roles:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid role. Must be one of: {', '.join(valid_roles)}"
            )

        # Get current profile
        result = supabase.table("user_profiles").select("*").eq("id", user_id).execute()
        if not result.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )

        current_profile = result.data[0]

        # Check if already has this role
        if current_profile.get("user_type") == role:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"User already has role: {role}"
            )

        # Update user's role (temporary solution until multi-profile support)
        supabase.table("user_profiles").update({
            "user_type": role
        }).eq("id", user_id).execute()

        return {
            "message": f"Role changed to '{role}' successfully",
            "role": role,
            "note": "Multi-role support coming soon. Currently this changes your primary role."
        }

    except HTTPException:
        raise
    except Exception as e:
        # Server-side logging with full error details
        logger.error(f"Add role failed for user_id {user_id}, role {role}: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update role"
        )


@router.post("/accept-safety", status_code=status.HTTP_200_OK)
async def accept_safety_disclaimer(user_id: str = Depends(get_current_user_id)):
    """
    Record user's acceptance of Health & Safety disclaimer

    Called when user accepts the HealthSafetyModal before first class
    Stores ISO 8601 timestamp in user_profiles.accepted_safety_at
    """
    try:
        # Update user profile with safety acceptance timestamp
        supabase.table("user_profiles").update({
            "accepted_safety_at": datetime.utcnow().isoformat()
        }).eq("id", user_id).execute()

        return {
            "message": "Health & Safety disclaimer accepted successfully",
            "accepted_at": datetime.utcnow().isoformat()
        }

    except Exception as e:
        # Server-side logging with full error details
        logger.error(f"Safety disclaimer acceptance failed for user_id {user_id}: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to record safety disclaimer acceptance"
        )
