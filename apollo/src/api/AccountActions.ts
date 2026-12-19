import axiosInstance from "@/api/axiosInstance";
import {AxiosResponse} from "axios";
import {Server} from "@/config"

export type LoginFormData = {
    email: string;
    password: string;
    cloudflareToken: string;
}
export type LoginResponseData = {
    code: number;
    message: string;
    data: {
        token: string;
        id: string;
        name: {
            givenName: string;
            middleName: string;
            familyName: string;
        };
        avatar: string;
        locale: string;
        language: string;
        birthday: {
            year: number;
            month: number;
            day: number;
        }
    }
}

// Login
export async function Login(data: LoginFormData): Promise<AxiosResponse<LoginResponseData>> {
    return axiosInstance.post(Server.service.account.login, {
        email: data.email,
        password: data.password,
        cloudflareToken: data.cloudflareToken
    })
}


export type RegisterFormData = {
    email: string;
    password: string;
    confirmedPassword: string;
    language: string;
    cloudflareToken: string;
}

export type RegisterResponseData = {
    code: number;
    message: string;
    data: {
        token: string;
    }
}
// Register
export function Register(data: RegisterFormData): Promise<AxiosResponse<RegisterResponseData>> {
    return axiosInstance.post(Server.service.account.register, {
        email: data.email,
        password: data.password,
        confirm_password: data.confirmedPassword,
        language: data.language,
        cloudflareToken: data.cloudflareToken,
    })
}

// VerifyToken
export async function VerifyToken(): Promise<boolean> {
    try {
        const response = await axiosInstance.post(Server.service.account.verifyToken)
        if (response.status === 200) {
            if (response.data.code === 200) {
                return response.data.data.ok
            }
        }
        return false;
    } catch (error) {
        return false;
    }
}

// GetUserInfoShort
// export async function GetUserInfoShort(): Promise<boolean> {
//     const response = await axiosInstance.post(Server.service.account.verifyToken)
//     if (response.status === 200) {
//         if (response.data.code === 200) {
//             return response.data.data.ok
//         }
//     }
// }

export type UserInfoResponseData = {
    code: number;
    message: string;
    data: {
        id: string,
        given_name: string;
        middle_name: string;
        family_name: string;
        avatar: string;
        birthday_year: number,
        birthday_month: number,
        birthday_day: number,
        notification_email: string;
        locate: string;
        language: string;
        create_time: string;
        last_login_time: string;
    }
}
// GetUserInfo
export async function GetUserInfo(): Promise<AxiosResponse<UserInfoResponseData>> {
    return axiosInstance.post(Server.service.account.getUserInfo)
}

export type OkResponseData = {
    code: number;
    message: string;
    // 选择“让其他设备退出”时，旧令牌全部失效，服务端为当前设备签发新令牌。
    data: { ok: boolean; token?: string };
}

export function UpdateName(givenName: string, middleName: string, familyName: string): Promise<AxiosResponse<OkResponseData>> {
    return axiosInstance.post(Server.service.account.updateName, {
        given_name: givenName,
        middle_name: middleName,
        family_name: familyName,
    })
}

export function UpdateBirthday(year: number, month: number, day: number): Promise<AxiosResponse<OkResponseData>> {
    return axiosInstance.post(Server.service.account.updateBirthday, {year, month, day})
}

export function UpdateLanguage(language: string): Promise<AxiosResponse<OkResponseData>> {
    return axiosInstance.post(Server.service.account.updateLanguage, {language})
}

import {Date, Contact, ThirdPartyAccount} from "@/types/User";

export type UserSecurityInfoResponseData = {
    code: number;
    message: string;
    data: {
        contacts: Contact[];

        passwordUpdatedDate: Date;
        accountSecurityTokenNum: number;
        passkeysNum: number;
        thirdPartyAccounts: ThirdPartyAccount;
    }
}
// GetUserSecurityInfo
export async function GetUserSecurityInfo(): Promise<AxiosResponse<UserSecurityInfoResponseData>> {
    return axiosInstance.post(Server.service.account.getUserSecurity)
}

export type AddContactResponseData = {
    code: number;
    message: string;
    data: { contact: Contact };
}

export function AddContact(value: string, type: 1 | 2, phoneRegion = ''): Promise<AxiosResponse<AddContactResponseData>> {
    return axiosInstance.post(Server.service.account.addContact, {
        value,
        type,
        phone_region: phoneRegion,
    })
}

export function RemoveContact(id: string): Promise<AxiosResponse<OkResponseData>> {
    return axiosInstance.post(Server.service.account.removeContact, {id})
}

export function ChangePassword(currentPassword: string, newPassword: string, confirmNewPassword: string, signOutEverywhere: boolean): Promise<AxiosResponse<OkResponseData>> {
    return axiosInstance.post(Server.service.account.changePassword, {
        current_password: currentPassword,
        new_password: newPassword,
        confirm_new_password: confirmNewPassword,
        sign_out_everywhere: signOutEverywhere,
    })
}

export function ChangeNotificationEmail(email: string): Promise<AxiosResponse<OkResponseData>> {
    return axiosInstance.post(Server.service.account.changeNotificationEmail, {email})
}

export function RemoveNotificationEmail(): Promise<AxiosResponse<OkResponseData>> {
    return axiosInstance.post(Server.service.account.removeNotificationEmail)
}

export function DeleteAccount(confirmation: string, currentPassword = ''): Promise<AxiosResponse<OkResponseData>> {
    return axiosInstance.post(Server.service.account.deleteAccount, {
        current_password: currentPassword,
        confirmation,
    })
}

export type SubsystemToken = {
    id: string;
    value: string;
    name: string;
    date: Date;
}
export type GetSubsystemTokensResponseData = {
    code: number;
    message: string;
    data: {
        tokens: SubsystemToken[];
    }
}
// Get 10 Subsystem Tokens
export async function GetTenSubsystemTokens(page: number): Promise<AxiosResponse<GetSubsystemTokensResponseData>> {
    if (page < 1) throw new Error('page must >= 1');
    return axiosInstance.post(Server.service.account.security.subsystemToken.getTenSubsystemToken, {
        page: page,
    })
}

export type GenerateSubsystemTokenResponseData = {
    code: number;
    message: string;
    data: {
        token: SubsystemToken;
    }
}
// Generate Subsystem Token
export async function GenerateSubsystemToken(name: string, scope: number[]): Promise<AxiosResponse<GenerateSubsystemTokenResponseData>> {
    if (scope.length == 0) throw new Error('scope is empty');
    return axiosInstance.post(Server.service.account.security.subsystemToken.generateSubsystemToken, {
        name: name,
        scope: scope, //JSON.stringify(scope),
    })
}

export type RemoveSubsystemTokenResponseData = {
    code: number;
    message: string;
    data: {
        ok: boolean;
    }
}
// Remove Subsystem Token
export async function RemoveSubsystemToken(id: string): Promise<AxiosResponse<RemoveSubsystemTokenResponseData>> {
    return axiosInstance.post(Server.service.account.security.subsystemToken.removeSubsystemToken, {
        id: id,
    })
}


// Passkeys
export type Passkey = {
    id: string;
    name: string;
    date: Date;
    isEnabled: boolean;
}

export type PasskeysRegisterStartResponseData = {
    code: number;
    message: string;
    data: {
        session_id: string;
        options_json: string;
    }
}
// Passkeys Register - start
export async function PasskeysRegisterStart(user_name?: string, display_name?: string): Promise<AxiosResponse<PasskeysRegisterStartResponseData>> {
    const data: {
        user_name: string
        display_name: string
    } = {
        user_name: user_name || '',
        display_name: display_name || '',
    }
    return axiosInstance.post(Server.service.account.passkeys.register.start, data);
}

export type PasskeysRegisterFinishResponseData = {
    code: number;
    message: string;
    data: {
        token: string;
    }
}
// Passkeys Register - finish
export async function PasskeysRegisterFinish(currentSession: string, language: string, finishOptions: unknown): Promise<AxiosResponse<PasskeysRegisterFinishResponseData>> {
    return axiosInstance.post(Server.service.account.passkeys.register.finish, {
        session_id: currentSession,
        language: language,
        credential: JSON.stringify(finishOptions)
    });
}

export type PasskeysLoginStartResponseData = {
    code: number;
    message: string;
    data: {
        options_json: string;
        session_id:   string;
    }
}
// Passkeys Login - start
export async function PasskeysLoginStart(): Promise<AxiosResponse<PasskeysLoginStartResponseData>> {
    return axiosInstance.post(Server.service.account.passkeys.login.start);
}

export type PasskeysLoginFinishResponseData = {
    code: number;
    message: string;
    data: {
        token: string;
    }
}
// Passkeys Login - finish
export async function PasskeysLoginFinish(session_id: string, finishLoginOptions: unknown): Promise<AxiosResponse<PasskeysLoginFinishResponseData>> {
    return axiosInstance.post(Server.service.account.passkeys.login.finish, {
        session_id: session_id,
        assertion: JSON.stringify(finishLoginOptions),
    });
}

export type ThirdPartyContinueResponseData = {
    code: number;
    message: string;
    data: {
        url: string;
    }
}
// 提供方后台登记的回调地址仍是旧版的前端 /login（Go 时代由前端接 code）。
// 记下这次跳转的是哪家，回到 /login 时把 code/state 原样转交后端回调，由后端换取身份并发 handoff。
const OAUTH_PROVIDER_KEY = 'apollo_oauth_provider'

export function rememberOAuthProvider(provider: string): void {
    sessionStorage.setItem(OAUTH_PROVIDER_KEY, provider)
}

/** 当前地址是提供方回跳（带 state 且带 code 或 error）时，返回后端回调地址；否则返回 null。 */
export function providerCallbackUrl(search: string): string | null {
    const query = new URLSearchParams(search)
    if (!query.get('state') || !(query.get('code') || query.get('error'))) return null
    const remembered = sessionStorage.getItem(OAUTH_PROVIDER_KEY)
    sessionStorage.removeItem(OAUTH_PROVIDER_KEY)
    // 记录丢失（换了标签页）时：只有 Google 会带 iss
    const provider = remembered === 'google' || remembered === 'github'
        ? remembered
        : (query.get('iss') ?? '').includes('accounts.google.com') ? 'google' : 'github'
    return `${Server.service.account.thirdParty.callback}/${provider}${search}`
}

// Third Party - Continue
export async function ThirdPartyContinue(provider: string): Promise<AxiosResponse<ThirdPartyContinueResponseData>> {
    rememberOAuthProvider(provider)
    return axiosInstance.post(Server.service.account.thirdParty.continue, {
        provider: provider,
    }, {withCredentials: true});
}
export type ThirdPartyBindResponseData = {
    code: number;
    message: string;
    data: {
        url: string;
    }
}
// Third Party - Bind
export async function ThirdPartyBind(provider: string): Promise<AxiosResponse<ThirdPartyBindResponseData>> {
    rememberOAuthProvider(provider)
    return axiosInstance.post(Server.service.account.thirdParty.bind, {
        provider: provider,
    }, {withCredentials: true});
}

export type ThirdPartyRemoveResponseData = {
    code: number;
    message: string;
    data: {
        ok: boolean;
    }
}

export type GetTenPasskeysResponseData = {
    code: number;
    message: string;
    data: {
        passkeys: Passkey[];
    }
}
// Get 10 Passkeys
export async function GetTenPasskeys(page: number): Promise<AxiosResponse<GetTenPasskeysResponseData>> {
    if (page < 1) throw new Error('page must >= 1');
    return axiosInstance.post(Server.service.account.security.passkeys.getTenPasskeys, {
        page: page,
    })
}

export type PasskeyBindStartResponseData = PasskeysRegisterStartResponseData
export type PasskeyBindFinishResponseData = {
    code: number;
    message: string;
    data: Omit<Passkey, 'isEnabled'>;
}

export function PasskeyBindStart(name: string): Promise<AxiosResponse<PasskeyBindStartResponseData>> {
    return axiosInstance.post(Server.service.account.passkeys.bind.start, {name})
}

export function PasskeyBindFinish(sessionId: string, credential: unknown, name: string): Promise<AxiosResponse<PasskeyBindFinishResponseData>> {
    return axiosInstance.post(Server.service.account.passkeys.bind.finish, {
        session_id: sessionId,
        credential: JSON.stringify(credential),
        name,
    })
}

export function RemovePasskey(id: string, signOutEverywhere = false): Promise<AxiosResponse<OkResponseData>> {
    return axiosInstance.post(Server.service.account.security.passkeys.removePasskey, {
        id,
        sign_out_everywhere: signOutEverywhere,
    })
}

// Third Party - Remove
export async function ThirdPartyRemove(thirdPartyId: number, signOutEverywhere = false): Promise<AxiosResponse<OkResponseData>> {
    return axiosInstance.post(Server.service.account.thirdParty.remove, {
        thirdPartyId: thirdPartyId,
        sign_out_everywhere: signOutEverywhere,
    });
}

// Third Party - Handoff：第三方登录回跳时 URL 只带一次性交换码，用它换令牌与资料（令牌从不出现在 URL 里）。
export async function ThirdPartyHandoff(code: string): Promise<AxiosResponse<LoginResponseData>> {
    return axiosInstance.post(Server.service.account.thirdParty.handoff, {code});
}

export type ThirdPartyAccountInfo = {
    id: number;
    provider: string;
    isBound:  boolean;
    content:  string;
}
export type ThirdPartyGetInfoResponseData = {
    code: number;
    message: string;
    data: {
        accounts: ThirdPartyAccountInfo[];
    }
}
// Third Party - Remove
export async function ThirdPartyGetInfo(): Promise<AxiosResponse<ThirdPartyGetInfoResponseData>> {
    return axiosInstance.post(Server.service.account.thirdParty.getInfo);
}
