package com.oneterm.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "spring.datasource.url=jdbc:sqlite:target/test-auth-admin.db")
@AutoConfigureMockMvc
class AuthAndSecurityTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private AdminInitializer adminInitializer;

    @Autowired
    private ObjectMapper objectMapper;

    @BeforeEach
    void setUp() {
        adminInitializer.ensureAdminExists();
        jdbcTemplate.update("UPDATE users SET failed_count = 0, locked_until = NULL, enabled = 1 WHERE username = '示例信息'");
    }

    @Test
    void unauthenticatedAccessToBusinessAndAdminEndpointsReturns401() throws Exception {
        mockMvc.perform(get("/api/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        mockMvc.perform(get("/api/admin/users"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    void adminAutoInitializedAndLoginSetsSessionAndCsrfCookie() throws Exception {
        String loginJson = objectMapper.writeValueAsString(Map.of(
                "username", "示例信息",
                "password", "Demo@123456"
        ));

        MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(loginJson))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("示例信息"))
                .andExpect(jsonPath("$.role").value("ADMIN"))
                .andReturn();

        Cookie xsrfCookie = loginResult.getResponse().getCookie("XSRF-TOKEN");
        assertNotNull(xsrfCookie, "XSRF-TOKEN cookie should be issued");
        assertFalse(xsrfCookie.isHttpOnly(), "XSRF-TOKEN cookie must be readable by SPA (HttpOnly=false)");

        MockHttpSession session = (MockHttpSession) loginResult.getRequest().getSession(false);
        assertNotNull(session);

        mockMvc.perform(get("/api/auth/me").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("示例信息"))
                .andExpect(jsonPath("$.role").value("ADMIN"));
    }

    @Test
    void fiveConsecutiveFailedLoginsLockAccountForTenMinutesWith423() throws Exception {
        jdbcTemplate.update("DELETE FROM users WHERE username = 'student_lock_test'");
        jdbcTemplate.update(
                "INSERT INTO users (username, password_hash, role, enabled, daily_token_limit, failed_count) VALUES (?, ?, 'USER', 1, 100000, 0)",
                "student_lock_test",
                passwordEncoder.encode("CorrectPass@123")
        );

        String wrongBody = objectMapper.writeValueAsString(Map.of(
                "username", "student_lock_test",
                "password", "WrongPass@000"
        ));

        // 第 1 ~ 4 次失败返回 401 UNAUTHORIZED
        for (int i = 1; i <= 4; i++) {
            mockMvc.perform(post("/api/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(wrongBody))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

            Integer count = jdbcTemplate.queryForObject(
                    "SELECT failed_count FROM users WHERE username = 'student_lock_test'",
                    Integer.class
            );
            assertEquals(i, count);
        }

        // 第 5 次连续失败返回 423 ACCOUNT_LOCKED，并写入 locked_until
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(wrongBody))
                .andExpect(status().is(423))
                .andExpect(jsonPath("$.code").value("ACCOUNT_LOCKED"));

        String lockedUntil = jdbcTemplate.queryForObject(
                "SELECT locked_until FROM users WHERE username = 'student_lock_test'",
                String.class
        );
        assertNotNull(lockedUntil);

        // 锁定期内即使输入正确密码也返回 423 ACCOUNT_LOCKED
        String rightBody = objectMapper.writeValueAsString(Map.of(
                "username", "student_lock_test",
                "password", "CorrectPass@123"
        ));
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(rightBody))
                .andExpect(status().is(423))
                .andExpect(jsonPath("$.code").value("ACCOUNT_LOCKED"));
    }

    @Test
    void normalUserAccessingAdminEndpointsReturns403() throws Exception {
        jdbcTemplate.update("DELETE FROM users WHERE username = 'normal_student'");
        jdbcTemplate.update(
                "INSERT INTO users (username, password_hash, role, enabled, daily_token_limit, failed_count) VALUES (?, ?, 'USER', 1, 100000, 0)",
                "normal_student",
                passwordEncoder.encode("Student@123")
        );

        MvcResult loginRes = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "normal_student",
                                "password", "Student@123"
                        ))))
                .andExpect(status().isOk())
                .andReturn();

        MockHttpSession userSession = (MockHttpSession) loginRes.getRequest().getSession(false);
        assertNotNull(userSession);

        mockMvc.perform(get("/api/admin/users").session(userSession))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        mockMvc.perform(get("/api/admin/llm-configs").session(userSession))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void demoLoadIdempotentlySeedsEventsChunksReviewTopicsAndVisualizations() throws Exception {
        // 清理原有 示例信息 数据
        jdbcTemplate.query(
                "SELECT id FROM users WHERE username = '示例信息'",
                (rs, rowNum) -> rs.getLong("id")
        ).forEach(uid -> {
            jdbcTemplate.update("DELETE FROM visualizations WHERE user_id = ?", uid);
            jdbcTemplate.update("DELETE FROM review_topics WHERE user_id = ?", uid);
            jdbcTemplate.update("DELETE FROM chunks WHERE user_id = ?", uid);
            jdbcTemplate.update("DELETE FROM events WHERE user_id = ?", uid);
            jdbcTemplate.update("DELETE FROM users WHERE id = ?", uid);
        });

        // 第一次调用 demo-load
        MvcResult firstRes = mockMvc.perform(post("/api/auth/demo-load"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("示例信息"))
                .andExpect(jsonPath("$.role").value("ADMIN"))
                .andReturn();

        JsonNode profile = objectMapper.readTree(firstRes.getResponse().getContentAsString());
        long demoUserId = profile.get("id").asLong();
        MockHttpSession session = (MockHttpSession) firstRes.getRequest().getSession(false);
        assertNotNull(session);

        assertEquals(9, jdbcTemplate.queryForObject("SELECT COUNT(*) FROM events WHERE user_id = ?", Integer.class, demoUserId));
        assertEquals(9, jdbcTemplate.queryForObject("SELECT COUNT(*) FROM chunks WHERE user_id = ? AND embedding IS NOT NULL", Integer.class, demoUserId));
        assertEquals(2, jdbcTemplate.queryForObject("SELECT COUNT(*) FROM review_topics WHERE user_id = ?", Integer.class, demoUserId));
        assertEquals(2, jdbcTemplate.queryForObject("SELECT COUNT(*) FROM visualizations WHERE user_id = ?", Integer.class, demoUserId));

        // 第二次幂等调用 demo-load，数据条数保持不变
        mockMvc.perform(post("/api/auth/demo-load").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(demoUserId));

        assertEquals(9, jdbcTemplate.queryForObject("SELECT COUNT(*) FROM events WHERE user_id = ?", Integer.class, demoUserId));
        assertEquals(9, jdbcTemplate.queryForObject("SELECT COUNT(*) FROM chunks WHERE user_id = ?", Integer.class, demoUserId));
        assertEquals(2, jdbcTemplate.queryForObject("SELECT COUNT(*) FROM review_topics WHERE user_id = ?", Integer.class, demoUserId));
        assertEquals(2, jdbcTemplate.queryForObject("SELECT COUNT(*) FROM visualizations WHERE user_id = ?", Integer.class, demoUserId));
    }

    @Test
    void disabledUserSessionIsRejectedImmediately() throws Exception {
        jdbcTemplate.update("DELETE FROM users WHERE username = 'disable_session_test'");
        jdbcTemplate.update(
                "INSERT INTO users (username, password_hash, role, enabled, daily_token_limit, failed_count) VALUES (?, ?, 'USER', 1, 100000, 0)",
                "disable_session_test",
                passwordEncoder.encode("UserPass@123")
        );

        MvcResult loginRes = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "disable_session_test",
                                "password", "UserPass@123"
                        ))))
                .andExpect(status().isOk())
                .andReturn();

        MockHttpSession session = (MockHttpSession) loginRes.getRequest().getSession(false);
        assertNotNull(session);

        // 停用账号后复用旧 Session 必须立即返回 401
        jdbcTemplate.update("UPDATE users SET enabled = 0 WHERE username = 'disable_session_test'");

        mockMvc.perform(get("/api/auth/me").session(session))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        mockMvc.perform(get("/api/events").session(session))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    void loginRotatesSessionIdToPreventSessionFixation() throws Exception {
        MockHttpSession preLoginSession = new MockHttpSession();
        String oldSessionId = preLoginSession.getId();

        MvcResult loginRes = mockMvc.perform(post("/api/auth/login")
                        .session(preLoginSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "示例信息",
                                "password", "Demo@123456"
                        ))))
                .andExpect(status().isOk())
                .andReturn();

        MockHttpSession postLoginSession = (MockHttpSession) loginRes.getRequest().getSession(false);
        assertNotNull(postLoginSession);
        assertNotEquals(oldSessionId, postLoginSession.getId(), "登录后会话 ID 必须轮换以防止会话固定攻击");
    }

    @Test
    void postWithSessionCookieWithoutCsrfHeaderReturns403() throws Exception {
        MvcResult loginRes = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "示例信息",
                                "password", "Demo@123456"
                        ))))
                .andExpect(status().isOk())
                .andReturn();

        MockHttpSession session = (MockHttpSession) loginRes.getRequest().getSession(false);
        assertNotNull(session);

        mockMvc.perform(post("/api/events")
                        .session(session)
                        .cookie(new Cookie("ONETERM_SESSION", session.getId()))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void adminLlmConfigRejectsUnsafeUrlSchemesAndMetadataIp() throws Exception {
        MvcResult loginRes = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "示例信息",
                                "password", "Demo@123456"
                        ))))
                .andExpect(status().isOk())
                .andReturn();

        MockHttpSession session = (MockHttpSession) loginRes.getRequest().getSession(false);
        Cookie xsrfCookie = loginRes.getResponse().getCookie("XSRF-TOKEN");
        assertNotNull(session);
        assertNotNull(xsrfCookie);

        for (String unsafeUrl : new String[]{"file:///etc/passwd", "http://169.254.169.254/latest/meta-data"}) {
            mockMvc.perform(post("/api/admin/llm-configs")
                            .session(session)
                            .cookie(xsrfCookie)
                            .header("X-XSRF-TOKEN", xsrfCookie.getValue())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "role", "chat",
                                    "name", "unsafe-test",
                                    "baseUrl", unsafeUrl,
                                    "model", "test-model",
                                    "apiKey", "dummy-test-key"
                            ))))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("BAD_REQUEST"));
        }
    }

    @Test
    void spoofedImageUploadRejectedByMagicBytes() throws Exception {
        MvcResult loginRes = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "示例信息",
                                "password", "Demo@123456"
                        ))))
                .andExpect(status().isOk())
                .andReturn();

        MockHttpSession session = (MockHttpSession) loginRes.getRequest().getSession(false);
        Cookie xsrfCookie = loginRes.getResponse().getCookie("XSRF-TOKEN");
        assertNotNull(session);
        assertNotNull(xsrfCookie);

        MockMultipartFile spoofed = new MockMultipartFile(
                "file",
                "fake.png",
                "image/png",
                "this is plain text pretending to be png".getBytes()
        );

        mockMvc.perform(multipart("/api/extract/file")
                        .file(spoofed)
                        .session(session)
                        .cookie(xsrfCookie)
                        .header("X-XSRF-TOKEN", xsrfCookie.getValue()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("BAD_REQUEST"));
    }

    @Test
    void registerCreatesNormalUserLogsInAndEnforcesUserRole() throws Exception {
        jdbcTemplate.update("DELETE FROM users WHERE LOWER(username) = LOWER('NewStudent_01')");

        String regJson = objectMapper.writeValueAsString(Map.of(
                "username", "NewStudent_01",
                "password", "SecurePass123"
        ));

        MvcResult regRes = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(regJson))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.username").value("NewStudent_01"))
                .andExpect(jsonPath("$.role").value("USER"))
                .andExpect(jsonPath("$.dailyTokenLimit").value(100000))
                .andExpect(jsonPath("$.enabled").value(true))
                .andReturn();

        Cookie xsrfCookie = regRes.getResponse().getCookie("XSRF-TOKEN");
        assertNotNull(xsrfCookie, "注册成功后应下发 XSRF-TOKEN Cookie");
        assertFalse(xsrfCookie.isHttpOnly());

        MockHttpSession session = (MockHttpSession) regRes.getRequest().getSession(false);
        assertNotNull(session);

        mockMvc.perform(get("/api/auth/me").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("NewStudent_01"))
                .andExpect(jsonPath("$.role").value("USER"));

        mockMvc.perform(get("/api/events").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        // 新注册普通账号越权访问管理后台必须返回 403
        mockMvc.perform(get("/api/admin/users").session(session))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void registerRejectsDuplicateReservedOrWeakCredentials() throws Exception {
        jdbcTemplate.update("DELETE FROM users WHERE LOWER(username) = LOWER('DupCheckUser')");

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "DupCheckUser",
                                "password", "ValidPass1"
                        ))))
                .andExpect(status().isCreated());

        // 大小写重复用户名返回 409 CONFLICT
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "dupcheckuser",
                                "password", "ValidPass1"
                        ))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CONFLICT"));

        // 保留名、过短名、含空格用户名返回 400
        for (String badUser : new String[]{"admin", "ADMIN", "a", "bad user", "user@name"}) {
            mockMvc.perform(post("/api/auth/register")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "username", badUser,
                                    "password", "ValidPass1"
                            ))))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("BAD_REQUEST"));
        }

        // 弱密码（不足 8 位、纯数字、纯字母）返回 400
        for (String badPass : new String[]{"Ab123", "12345678", "abcdefgh"}) {
            mockMvc.perform(post("/api/auth/register")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "username", "WeakPassCheck",
                                    "password", badPass
                            ))))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("BAD_REQUEST"));
        }
    }

    @Test
    void registerRotatesSessionIdAndIsolatesDataFromDemoUser() throws Exception {
        jdbcTemplate.update("DELETE FROM users WHERE LOWER(username) = LOWER('IsolatedStudent')");

        // 确保示例信息拥有演示数据
        mockMvc.perform(post("/api/auth/demo-load"))
                .andExpect(status().isOk());

        MockHttpSession preSession = new MockHttpSession();
        String oldSessionId = preSession.getId();

        MvcResult regRes = mockMvc.perform(post("/api/auth/register")
                        .session(preSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "IsolatedStudent",
                                "password", "IsolatePass9"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.role").value("USER"))
                .andReturn();

        MockHttpSession postSession = (MockHttpSession) regRes.getRequest().getSession(false);
        assertNotNull(postSession);
        assertNotEquals(oldSessionId, postSession.getId(), "注册后会话 ID 必须轮换以防止会话固定攻击");

        mockMvc.perform(get("/api/events").session(postSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }
}
