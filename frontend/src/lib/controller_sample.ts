import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
    type AccountData,
    type LoginAuditLogFilters,
    type LoginAuditLogRecord,
    type SystemAuditLogFilters,
    type SystemAuditLogRecord,

    getAccounts,
    getAccountSearchByUserId,
    getAccountList,
    getAccountSummary,
    getLoginAuditLogs,
    getSystemAuditLogs,
    createAccountByFileInput,
    createAccountByFormInput,
    patchUpdateAccount,
    batchDeleteAccountsByUserIds,
    deleteAccountByUserId,
    patchUpdatePassword,
    getLogin,
    downloadBlobFile,
    exportFileByPath,

    get9IntelligencesCatalog,
    get9IntelligencesPeriods,
    get9IntelligencesYears,
    get9IntelligencesPeriodsByAcademicYear,
    get9IntelligencesRecordByUserId,
    get9IntelligencesRecordByUserIdPeriod,
    get9IntelligencesRecordBySourceTypeUserIdPeriod,
    get9IntelligencesRecordByUserIdPeriodSourceType,
    get9IntelligencesYearScoresByUserIdYear,
    post9IntelligencesCatalogBySourceType,
    post9IntelligencesRecordsBySourceType,
    delete9IntelligencesRecordsBySourceType,
    delete9IntelligencesCatalogBySourceType,
    get9IntelligencesAiReport,
    get9IntelligencesAiReportByUserId,
    get9IntelligencesAiReportByUserIdYear,

    postAcademicAssessmentRecords,
    postAcademicAssessmentCatalog,
    deleteAcademicAssessmentRecords,
    deleteAcademicAssessmentCatalog,

    getGrowthDevelopmentRecords,
    getGrowthDevelopmentRecordsByUserId,
    getGrowthDevelopmentRecordsByUserIdYear,
    getGrowthDevelopmentCatalog,
    getGrowthDevelopmentYears,
    postGrowthDevelopmentRecords,
    postGrowthDevelopmentCatalog,
    deleteGrowthDevelopmentRecords,
    deleteGrowthDevelopmentCatalog,
    getGrowthDevelopmentAiReportByUserIdYear,

    getAwardRecords,
    getAwardRecordsByUserId,
    getAwardRecordsByUserIdYear,
    postAwardRecords,
    postAwardCatalog,
    deleteAwardRecords,
    deleteAwardCatalog,

    getSecondarySchoolAiReport,
    getSecondarySchoolPlacesAllocationRecords,
    getSecondarySchoolPlacesAllocationRecordYears,
    getSecondarySchoolPlacesAllocationRecordsByYear,
    postSecondarySchoolPlacesAllocationRecords,
    deleteSecondarySchoolPlacesAllocationRecords,

    getExtracurricularActivityRecords,
    getExtracurricularActivityRecordsByUserId,
    getExtracurricularActivityRecordsByUserIdYear,
    postExtracurricularActivityRecords,
    postExtracurricularActivityCatalog,
    deleteExtracurricularActivityRecords,
    deleteExtracurricularActivityCatalog,
    postMiRecords,
    postMiCatalog,
    deleteMiRecords,
    deleteMiCatalog,

    postSpecialClassRecords,
    postSpecialClassCatalog,
    deleteSpecialClassRecords,
    deleteSpecialClassCatalog,

    getCmsIntelligenceIntroduction,
    getCmsIntelligenceReport,
    getCmsIntelligenceReportBySourceType,
    postCmsIntelligenceReport,
    postCmsIntelligenceIntroduction,

    postUploadController,
    getUploadController,

    exportAccountsToExcel,
    getScoreRatioManagement,
    postScoreRatioManagement,
    postUploadTemplateFile,
    postTheBestNumberOfResults,
    getTheBestNumberOfResults,
    summarizeScore,
    postDraft9IntelligencesAiReport,
    postDraftGrowthDevelopmentAiReport,
    postGrowthDevelopmentAiReportByFile,
    deleteGrowthDevelopmentAiReportBySourceType,
    getExtracurricularActivityCatalog,
    getMiCatalog,
    getIndexAnalysisAiReport

} from '@/lib/post.tsx';
import { setSessionExpiry } from '@/lib/client.tsx';

// account - start

export const useAccounts = () => {
    return useQuery({
        queryKey: ["Accounts"],
        queryFn: () => getAccounts(),
    });
}

export const useAccountSearchByUserId = (userId: string) => {
    return useQuery({
        queryKey: ["AccountByUserId"],
        queryFn: () => getAccountSearchByUserId(userId),
    });
}

export const useAccountList = (page: number, limit: number, accountType?: string, className?: string, searchParam?: string, options?: { enabled?: boolean }) => {
    return useQuery({
        queryKey: ["AccountList", accountType, className, searchParam, page, limit],
        queryFn: () => getAccountList(page, limit, accountType, className, searchParam),
        enabled: options?.enabled,
    });
}

export const useAccountByFileInput = () => {
    return useMutation({
        mutationFn: (accountData: FormData) => createAccountByFileInput(accountData),
        onSuccess: (data) => {
            console.log('成功加入新帳號，API 回應:', data);
        },
        onError: (error) => {
            console.error('Error occurred while creating account:', error);
        }
    });
}

export const useAccountByFormInput = () => {
    return useMutation({
        mutationFn: (accountData: AccountData) => createAccountByFormInput(accountData),
        onSuccess: (data) => {
            console.log('成功加入新帳號，API 回應:', data);
        },
        onError: (error) => {
            console.error('Error occurred while creating account:', error);
        }
    });
};

export const useExportAccountsToExcel = () => {
    return useMutation({
        mutationFn: async () => {
            return exportAccountsToExcel();
        },
        onSuccess: (data) => {
            downloadBlobFile(data, 'accounts_export.xlsx');
        },
        onError: (error) => {
            console.error('Error occurred while exporting accounts:', error);
        }
    });
};

export const useExportFileDownload = () => {
    return useMutation({
        mutationFn: async ({ path }: { path: string; fileName: string }) => exportFileByPath(path),
        onSuccess: (data, variables) => {
            downloadBlobFile(data, variables.fileName);
        },
        onError: (error) => {
            console.error('Error occurred while exporting file:', error);
        }
    });
};

export const usePatchUpdateAccount = () => {
    return useMutation({
        mutationFn: ({ strn, updateData }: { strn: string, updateData: Partial<AccountData> }) => patchUpdateAccount(strn, updateData),
        onSuccess: (data) => {
            console.log('成功更新帳號資料，API 回應:', data);
        },
        onError: (error) => {
            console.error('Error occurred while updating account:', error);
        }
    });
}

export const useDeleteAccountByUserId = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (strn: string) =>
            deleteAccountByUserId(strn),
        onSuccess: async () => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["Accounts"] }),
                queryClient.invalidateQueries({ queryKey: ["AccountList"] }),
            ]);
        },
        onError: (error) => {
            console.error('Error occurred while deleting account:', error);
        }
    });
};

export const useBatchDeleteAccounts = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (strnArray: string[]) => batchDeleteAccountsByUserIds(strnArray),
        onSuccess: async () => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["Accounts"] }),
                queryClient.invalidateQueries({ queryKey: ["AccountList"] }),
            ]);
        },
        onError: (error) => {
            console.error('Error occurred while batch deleting accounts:', error);
        }
    });
};

export const usePatchUpdatePassword = () => {
    return useMutation({
        mutationFn: ({ strn, newPassword }: { strn: string, newPassword: string }) =>
            patchUpdatePassword(strn, newPassword),
        onSuccess: () => {
            return { success: true, message: '密碼更新成功' };
        }
    });
};

export const useAccountSummary = (options?: { enabled?: boolean }) => {
    return useQuery({
        queryKey: ["AccountSummary"],
        queryFn: () => getAccountSummary(),
        enabled: options?.enabled,
    });
}

export const useSystemAuditLogs = (page: number, limit: number, filters: SystemAuditLogFilters = {}, options?: { enabled?: boolean }) => {
    return useQuery<{ success: boolean; data: SystemAuditLogRecord[]; pagination: { total_items: number; total_pages: number; current_page: number; page_size: number } }>({
        queryKey: ["SystemAuditLogs", page, limit, filters],
        queryFn: () => getSystemAuditLogs(page, limit, filters),
        enabled: options?.enabled ?? true,
    });
}

export const useLoginAuditLogs = (page: number, limit: number, filters: LoginAuditLogFilters, options?: { enabled?: boolean }) => {
    return useQuery<{ success: boolean; data: LoginAuditLogRecord[]; pagination: { total_items: number; total_pages: number; current_page: number; page_size: number } }>({
        queryKey: ["LoginAuditLogs", page, limit, filters],
        queryFn: () => getLoginAuditLogs(page, limit, filters),
        enabled: options?.enabled ?? true,
    });
}

export const executeLogin = async (username: string, password: string) => {
    try {
        const data = await getLogin(username, password);
        console.log('Login successful:', data);
        setSessionExpiry();
        sessionStorage.setItem("isLoggedIn", 'true');
        sessionStorage.setItem('token', data.token);
        sessionStorage.setItem('account_type', data.user.account_type);
        sessionStorage.setItem('class_name', data.user.class_name);
        sessionStorage.setItem('class_no', data.user.class_no);
        sessionStorage.setItem('strn', data.user.strn);
        sessionStorage.setItem('student_chn_name', data.user.student_chn_name);
        sessionStorage.setItem('student_eng_name', data.user.student_eng_name);
        return { success: true, message: '登入成功' };
    } catch (error: any) {
        const errorMessage = error instanceof Error ? error.message : '密碼錯誤或帳號不正確';
        return { success: false, message: errorMessage };
    }
}

// account - end

// 9 - intelligences start

export const use9IntelligencesCatalog = () => {
    return useQuery({
        queryKey: ["9IntelligencesCatalog"],
        queryFn: () => get9IntelligencesCatalog(),
    });
}

export const use9IntelligencesPeriods = (id: string) => {
    console.log("ids", id);
    return useQuery({
        queryKey: ["9IntelligencesPeriods", id],
        queryFn: () => get9IntelligencesPeriods(id),
    });
}

export const use9IntelligencesPeriodsByAcademicYear = (year: string) => {
    return useQuery({
        queryKey: ["9IntelligencesPeriods"],
        queryFn: () => get9IntelligencesPeriodsByAcademicYear(year),
    });
}

export const use9IntelligencesYears = () => {
    return useQuery({
        queryKey: ["9IntelligencesYears"],
        queryFn: () => get9IntelligencesYears(),
    });
}


export const use9IntelligencesRecordByUserId = (userId: string) => {
    return useQuery({
        queryKey: ["9IntelligencesRecordByUserId", userId],
        queryFn: () => get9IntelligencesRecordByUserId(userId),
    });
};

export const use9IntelligencesRecordByUserIdPeriod = (userId: string, period: string) => {
    return useQuery({
        queryKey: ["9IntelligencesRecordByUserIdPeriod", userId, period],
        queryFn: () => get9IntelligencesRecordByUserIdPeriod(userId, period),
    });
};

export const use9IntelligencesRecordByUserIdPeriodSourceType = (userId: string, period: string, sourceType: string) => {
    return useQuery({
        queryKey: ["9IntelligencesRecordByUserIdPeriodSourceType", userId, period, sourceType],
        queryFn: () => get9IntelligencesRecordByUserIdPeriodSourceType(userId, period, sourceType),
        enabled: !!userId && !!period
    });
};

export const use9IntelligencesRecordBySourceTypeUserIdPeriod = (sourceType: string, userId: string, period: string) => {
    console.log(sourceType, userId, period);
    return useQuery({
        queryKey: ["9IntelligencesRecordBySourceTypeUserIdPeriod", sourceType, userId, period],
        queryFn: () => get9IntelligencesRecordBySourceTypeUserIdPeriod(sourceType, userId, period),
    });
};

export const use9IntelligencesYearScoresByUserIdYear = (userId: string, year: string) => {
    return useQuery({
        queryKey: ["9IntelligencesYearScoresByUserIdYear", userId, year],
        queryFn: () => get9IntelligencesYearScoresByUserIdYear(userId, year),
    });
};

export const usePost9IntelligencesCatalogBySourceType = (type: string) => {
    return useMutation({
        mutationFn: (file: FormData) => post9IntelligencesCatalogBySourceType(type, file),
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
};

export const usePost9IntelligencesRecordsBySourceType = (type: string) => {
    return useMutation({
        mutationFn: (file: FormData) => post9IntelligencesRecordsBySourceType(type, file),
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
};

export const useDelete9IntelligencesRecordsBySourceType = (type: string) => {
    return useMutation({
        mutationFn: () => delete9IntelligencesRecordsBySourceType(type),
        onError: (error) => {
            console.error('刪除 API 發生錯誤:', error);
        }
    });
};

export const useDelete9IntelligencesCatalogBySourceType = (type: string) => {
    return useMutation({
        mutationFn: () => delete9IntelligencesCatalogBySourceType(type),
        onError: (error) => {
            console.error('刪除 API 發生錯誤:', error);
        }
    });
};



export const useGetScoreRatioManagement = () => {
    return useQuery({
        queryKey: ["ScoreRatioManagement"],
        queryFn: () => getScoreRatioManagement(),
    });
};

export const useGetTheBestNumberOfResults = () => {
    return useQuery({
        queryKey: ["TheBestNumberOfResults"],
        queryFn: () => getTheBestNumberOfResults(),
    });
};

// 9 -intelligence end

// academic score - start

export const usePostAcademicAssessmentRecords = () => {
    return useMutation({
        mutationFn: (file: FormData) => postAcademicAssessmentRecords(file),
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
}

export const usePostAcademicAssessmentCatalog = () => {
    return useMutation({
        mutationFn: (file: FormData) => postAcademicAssessmentCatalog(file),
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
}

export const useDeleteAcademicAssessmentRecords = () => {
    return useMutation({
        mutationFn: () => deleteAcademicAssessmentRecords(),
        onError: (error) => {
            console.error('刪除 API 發生錯誤:', error);
        }
    });
};

export const useDeleteAcademicAssessmentCatalog = () => {
    return useMutation({
        mutationFn: () => deleteAcademicAssessmentCatalog(),
        onError: (error) => {
            console.error('刪除 API 發生錯誤:', error);
        }
    });
};

// academic score - end

// growth development - start

export const useGrowthDevelopmentYears = () => {
    return useQuery({
        queryKey: ["GrowthDevelopmentYears"],
        queryFn: () => getGrowthDevelopmentYears(),
    });
};

export const useGrowthDevelopmentRecords = () => {
    return useQuery({
        queryKey: ["GrowthDevelopmentRecords"],
        queryFn: () => getGrowthDevelopmentRecords(),
    });
};

export const useGrowthDevelopmentRecordsByUserId = (userId: string) => {
    return useQuery({
        queryKey: ["GrowthDevelopmentRecordsByUserId", userId],
        queryFn: () => getGrowthDevelopmentRecordsByUserId(userId),
    });
};

export const useGrowthDevelopmentRecordsByUserIdYear = (userId: string, year: string) => {
    return useQuery({
        queryKey: ["GrowthDevelopmentRecordsByUserIdYear", userId, year],
        queryFn: () => getGrowthDevelopmentRecordsByUserIdYear(userId, year),
    });
};

export const useGrowthDevelopmentCatalog = () => {
    return useQuery({
        queryKey: ["GrowthDevelopmentCatalog"],
        queryFn: () => getGrowthDevelopmentCatalog(),
    });
};

export const usePostGrowthDevelopmentRecords = () => {
    return useMutation({
        mutationFn: (file: FormData) => postGrowthDevelopmentRecords(file),
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
}

export const usePostGrowthDevelopmentCatalog = () => {
    return useMutation({
        mutationFn: (file: FormData) => postGrowthDevelopmentCatalog(file),
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
}

export const useDeleteGrowthDevelopmentRecords = () => {
    return useMutation({
        mutationFn: () => deleteGrowthDevelopmentRecords(),
        onError: (error) => {
            console.error('刪除 API 發生錯誤:', error);
        }
    });
};

export const useDeleteGrowthDevelopmentCatalog = () => {
    return useMutation({
        mutationFn: () => deleteGrowthDevelopmentCatalog(),
        onError: (error) => {
            console.error('刪除 API 發生錯誤:', error);
        }
    });
};

// growth development - end

// award - start

export const useAwardRecords = () => {
    return useQuery({
        queryKey: ["AwardRecords"],
        queryFn: () => getAwardRecords(),
    });
};

export const useAwardRecordsByUserId = (userId: string) => {
    return useQuery({
        queryKey: ["AwardRecordsByUserId", userId],
        queryFn: () => getAwardRecordsByUserId(userId),
    });
};

export const useAwardRecordsByUserIdYear = (userId: string, year: string) => {
    return useQuery({
        queryKey: ["AwardRecordsByUserIdYear", userId, year],
        queryFn: () => getAwardRecordsByUserIdYear(userId, year),
    });
};

export const usePostAwardRecords = () => {
    return useMutation({
        mutationFn: (file: FormData) => postAwardRecords(file),
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
}

export const usePostAwardCatalog = () => {
    return useMutation({
        mutationFn: (file: FormData) => postAwardCatalog(file),
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
}

export const useDeleteAwardRecords = () => {
    return useMutation({
        mutationFn: () => deleteAwardRecords(),
        onError: (error) => {
            console.error('刪除 API 發生錯誤:', error);
        }
    });
}

export const useDeleteAwardCatalog = () => {
    return useMutation({
        mutationFn: () => deleteAwardCatalog(),
        onError: (error) => {
            console.error('刪除 API 發生錯誤:', error);
        }
    });
}

// award - end

// secondary school - start

export const useSecondarySchoolPlacesAllocationRecords = () => {
    return useQuery({
        queryKey: ["SecondarySchoolPlacesAllocationRecords"],
        queryFn: () => getSecondarySchoolPlacesAllocationRecords(),
    });
}

export const useSecondarySchoolPlacesAllocationRecordsByAcademicYear = (academicYear: string) => {
    return useQuery({
        queryKey: ["SecondarySchoolPlacesAllocationRecords", academicYear],
        queryFn: () => getSecondarySchoolPlacesAllocationRecordsByYear(academicYear),
    });
}

export const useSecondarySchoolPlacesAllocationRecordYears = () => {
    return useQuery({
        queryKey: ["SecondarySchoolPlacesAllocationRecordYears"],
        queryFn: () => getSecondarySchoolPlacesAllocationRecordYears(),
    });
}

export const useSecondarySchoolAiReport = (academicYear: string) => {
    return useQuery({
        queryKey: ["SecondarySchoolAiReport", academicYear],
        queryFn: () => getSecondarySchoolAiReport(academicYear),
    });
};

export const usePostSecondarySchoolPlacesAllocationRecords = () => {
    return useMutation({
        mutationFn: (file: FormData) => postSecondarySchoolPlacesAllocationRecords(file),
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
};

export const useDeleteSecondarySchoolPlacesAllocationRecords = () => {
    return useMutation({
        mutationFn: () => deleteSecondarySchoolPlacesAllocationRecords(),
        onError: (error) => {
            console.error('刪除 API 發生錯誤:', error);
        }
    });
};

// secondary school - end

// extra curricular activity - start
export const useExtracurricularActivityCatalog = () => {
    return useQuery({
        queryKey: ["ExtracurricularActivityCatalog"],
        queryFn: () => getExtracurricularActivityCatalog(),
    });
}

export const useExtracurricularActivityRecords = () => {
    return useQuery({
        queryKey: ["ExtracurricularActivityRecords"],
        queryFn: () => getExtracurricularActivityRecords(),
    });
}

export const useExtracurricularActivityRecordsByUserId = (userId: string) => {
    return useQuery({
        queryKey: ["ExtracurricularActivityRecordsByUserId", userId],
        queryFn: () => getExtracurricularActivityRecordsByUserId(userId),
    });
}

export const useExtracurricularActivityRecordsByUserIdYear = (userId: string, year: string) => {
    return useQuery({
        queryKey: ["ExtracurricularActivityRecordsByUserIdYear", userId, year],
        queryFn: () => getExtracurricularActivityRecordsByUserIdYear(userId, year),
    });
}

export const usePostExtracurricularActivityRecords = () => {
    return useMutation({
        mutationFn: (file: FormData) => postExtracurricularActivityRecords(file),
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
}

export const usePostExtracurricularActivityCatalog = () => {
    return useMutation({
        mutationFn: (file: FormData) => postExtracurricularActivityCatalog(file),
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
}

export const useDeleteExtracurricularActivityRecords = () => {
    return useMutation({
        mutationFn: () => deleteExtracurricularActivityRecords(),
        onError: (error) => {
            console.error('刪除 API 發生錯誤:', error);
        }
    });
}

export const useDeleteExtracurricularActivityCatalog = () => {
    return useMutation({
        mutationFn: () => deleteExtracurricularActivityCatalog(),
        onError: (error) => {
            console.error('刪除 API 發生錯誤:', error);
        }
    });
}

// extra curricular activity - end

// mi - start
export const useMiCatalog = () => {
    return useQuery({
        queryKey: ["MiCatalog"],
        queryFn: () => getMiCatalog(),
    });
}

export const usePostMiRecords = () => {
    return useMutation({
        mutationFn: (file: FormData) => postMiRecords(file),
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
}

export const usePostMiCatalog = () => {
    return useMutation({
        mutationFn: (file: FormData) => postMiCatalog(file),
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
}

export const useDeleteMiRecords = () => {
    return useMutation({
        mutationFn: () => deleteMiRecords(),
        onError: (error) => {
            console.error('刪除 API 發生錯誤:', error);
        }
    });
}

export const useDeleteMiCatalog = () => {
    return useMutation({
        mutationFn: () => deleteMiCatalog(),
        onError: (error) => {
            console.error('刪除 API 發生錯誤:', error);
        }
    });
}

// mi - end

// special class - start

export const usePostSpecialClassRecords = () => {
    return useMutation({
        mutationFn: (file: FormData) => postSpecialClassRecords(file),
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
}

export const usePostSpecialClassCatalog = () => {
    return useMutation({
        mutationFn: (file: FormData) => postSpecialClassCatalog(file),
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
}

export const useDeleteSpecialClassRecords = () => {
    return useMutation({
        mutationFn: () => deleteSpecialClassRecords(),
        onError: (error) => {
            console.error('刪除 API 發生錯誤:', error);
        }
    });
}

export const useDeleteSpecialClassCatalog = () => {
    return useMutation({
        mutationFn: () => deleteSpecialClassCatalog(),
        onError: (error) => {
            console.error('刪除 API 發生錯誤:', error);
        }
    });
}
// special class - end

// summarize score - start
export const useSummarizeScore = (userId: string, year: string) => {
    return useQuery({
        queryKey: ["SummarizeScore", userId, year],
        queryFn: () => summarizeScore(userId, year),
        enabled: !!userId && !!year,
    });
}
// summarize score - end

// cms - start

export const useCmsIntelligenceIntroduction = () => {
    return useQuery({
        queryKey: ["CmsIntelligenceIntroduction"],
        queryFn: () => getCmsIntelligenceIntroduction(),
    });
}

export const usePostUploadController = () => {
    return useMutation({
        mutationFn:(control:any[])=>{
            return postUploadController(control);
        },
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
};

export const useGetUploadController = () => {
    return useQuery({
        queryKey: ["UploadController"],
        queryFn: () => getUploadController(),
    });
};

export const useCmsIntelligenceReport = () => {
    return useQuery({
        queryKey: ["CmsIntelligenceReport"],
        queryFn: () => getCmsIntelligenceReport(),
    });
}

export const useCmsIntelligenceReportBySourceType = (sourceType: string) => {
    return useQuery({
        queryKey: ["CmsIntelligenceReport", sourceType],
        queryFn: () => getCmsIntelligenceReportBySourceType(sourceType),
    });
}

export const usePostCmsIntelligenceIntroduction = () => {
    return useMutation({
        mutationFn: ({ header: introductionHeader, content: introductionContent }: { header: any; content: any }) => {
            const header = introductionHeader || "";
            const content = introductionContent || "";

            console.log('Introduction contentabc:', content);


            const data = [{
                header: header,
                content: content
            }];
            return postCmsIntelligenceIntroduction(data);
        },
        onSuccess: () => {
            return { success: true, message: '內容上傳成功！' };
        },
        onError: (error) => {
            console.error('Error occurred while uploading:', error);
            return { success: false, message: "上傳失敗，請檢查網絡環境，稍後重新登入再試。" };
        }
    });
}

export const usePostCmsIntelligenceReport = () => {
    return useMutation({
        mutationFn: ({ formData, currentReport }: { formData: FormData; currentReport: any }) => {
            const title = formData.get("content-title") || "";
            const subtitle = formData.get("content-subtitle") || "";

            const data = [{
                type: currentReport?.type,
                name: currentReport?.name,
                title: title,
                subtitle: subtitle,
            }];
            return postCmsIntelligenceReport(data);
        },
        onSuccess: () => {
            return { success: true, message: '內容上傳成功！' };
        },
        onError: (error) => {
            console.error('Error occurred while uploading:', error);
            return { success: false, message: "上傳失敗，請檢查網絡環境，稍後重新登入再試。" };
        }
    });
}

export const usePostScoreRatioManagement = () => {
    return useMutation({
        mutationFn: (scores: any[]) => {
            return postScoreRatioManagement(scores);
        },
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
};

export const usePostTheBestNumberOfResults = () => {
    return useMutation({
        mutationFn: (data: any[]) => {
            return postTheBestNumberOfResults(data);
        },
        onError: (error) => {
            console.error('Error occurred while uploading:', error);
            return { success: false, message: "上傳失敗，請檢查網絡環境，稍後重新登入再試。" };
        }
    });
}

// cms - end

// upload template - start
export const usePostUploadTemplateFile = () => {
    return useMutation({
        mutationFn: (file: FormData) => postUploadTemplateFile(file),
        onError: (error) => {
            console.error('上傳 API 發生錯誤:', error);
        }
    });
}
// upload template - end

// AI information - edit
// 9 intelligences AI report
export const use9IntelligencesAiReport = () => {
    return useQuery({
        queryKey: ["9IntelligencesAiReport"],
        queryFn: () => get9IntelligencesAiReport(),
    });
}

export const use9IntelligencesAiReportByUserId = (userId: string) => {
    return useQuery({
        queryKey: ["9IntelligencesAiReportByUserId", userId],
        queryFn: () => get9IntelligencesAiReportByUserId(userId),
        enabled: Boolean(userId?.trim()),
    });
}

export const use9IntelligencesAiReportByUserIdYear = (userId: string, year: string, type?: string) => {
    return useQuery({
        queryKey: ["9IntelligencesAiReportByUserIdYear", userId, year, type],
        queryFn: () => get9IntelligencesAiReportByUserIdYear(userId, year, type),
        enabled: Boolean(userId?.trim() && year?.trim()),
    });
}

export const usePostDraft9IntelligencesAiReport = () => {
    return useMutation({
        mutationFn: ({ data, type }: { data: any; type?: string }) => {
            return postDraft9IntelligencesAiReport(data, type);
        },
        onError: (error) => {
            console.error('Error occurred while uploading draft 9 Intelligences AI report:', error);
        }
    });
}

// growth development AI report
export const useGrowthDevelopmentAiReportByUserIdYear = (userId: string, year: string, type?: string) => {
    return useQuery({
        queryKey: ["GrowthDevelopmentAiReportByUserIdYear", userId, year, type],
        queryFn: () => getGrowthDevelopmentAiReportByUserIdYear(userId, year, type),
        enabled: Boolean(userId?.trim() && year?.trim()),
    });
};

export const usePostDraftGrowthDevelopmentAiReport = () => {
    return useMutation({
        mutationFn: ({ data, type }: { data: any; type?: string }) => {
            return postDraftGrowthDevelopmentAiReport(data, type);
        },
        onError: (error) => {
            console.error('Error occurred while uploading draft Growth Development AI report:', error);
        }
    });
};

export const usePostGrowthDevelopmentAiReportByFile = (type: string) => {
    return useMutation({
        mutationFn: (file: FormData) => {
            return postGrowthDevelopmentAiReportByFile(type, file);
        },
        onError: (error) => {
            console.error('Error occurred while uploading draft Growth Development AI report by file:', error);
        }
    });
};

export const useDeleteGrowthDevelopmentAiReportBySourceType = (type: string) => {
    return useMutation({
        mutationFn: () => deleteGrowthDevelopmentAiReportBySourceType(type),
        onError: (error) => {
            console.error('刪除 API 發生錯誤:', error);
        }
    });
};

export const useGetIndexAiReport = (sourceType: string) => {
    return useQuery({
        queryKey: ["IndexAiReport", sourceType],
        queryFn: () => getIndexAnalysisAiReport(sourceType),
        enabled: true,
        refetchOnWindowFocus: 'always',
    });
};




