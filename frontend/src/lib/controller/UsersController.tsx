import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { postLogin } from '@/lib/model/UsersModel';


export const executeLogin = async (schoolCode: string, username: string, password: string) => {
    try {
        const data = await postLogin(schoolCode, username, password);
        console.log('Login successful:', data);

        return { success: true, message: '登入成功' };
    } catch (error: any) {
        const errorMessage = error instanceof Error ? error.message : '密碼錯誤或帳號不正確';
        return { success: false, message: errorMessage };
    }
}